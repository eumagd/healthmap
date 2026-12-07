// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthRegistry.sol";
import "./MedicalRecords.sol";

contract AccessGrants {
    enum Category { Exam, Diagnosis, Prescription }

    uint8 public constant READ = 1;
    uint8 public constant WRITE = 2;
    uint8 private constant VALID_CATEGORIES_MASK = 7;
    uint8 private constant VALID_PERMISSIONS_MASK = READ | WRITE;

    struct Grant {
        uint256 id;
        address patient;
        address grantee;
        uint8 categoriesMask;
        uint8 permissions;
        uint64 createdAt;
        uint64 expiresAt;
        bool revoked;
    }

    HealthRegistry public immutable healthRegistry;
    MedicalRecords public immutable medicalRecords;

    mapping(uint256 => Grant) private grants;
    mapping(uint256 => uint256[]) private grantRecordIds;
    mapping(uint256 => mapping(uint256 => bool)) private grantRecordScope;
    mapping(address => uint256[]) private patientGrantIds;

    uint256 private _grantCount;

    event AccessGranted(
        uint256 indexed grantId,
        address indexed patient,
        address indexed grantee,
        uint8 categoriesMask,
        uint8 permissions,
        uint64 expiresAt
    );
    event AccessRevoked(uint256 indexed grantId, address indexed patient);

    error InvalidRegistry();
    error InvalidPatient();
    error InvalidGrantee();
    error InvalidCategories();
    error InvalidPermissions();
    error InvalidExpiration();
    error InvalidRecordScope();
    error DuplicateRecordId();
    error GrantNotFound();
    error UnauthorizedRevocation();
    error GrantAlreadyRevoked();

    constructor(address registryAddress, address recordsAddress) {
        if (
            registryAddress.code.length == 0
            || recordsAddress.code.length == 0
        ) {
            revert InvalidRegistry();
        }
        healthRegistry = HealthRegistry(registryAddress);
        medicalRecords = MedicalRecords(recordsAddress);
    }

    function grantAccess(
        address grantee,
        uint8 categoriesMask,
        uint8 permissions,
        uint64 expiresAt,
        uint256[] calldata recordIds
    ) external returns (uint256) {
        if (!healthRegistry.isValidated(msg.sender, HealthRegistry.Role.Patient)) {
            revert InvalidPatient();
        }
        if (
            !healthRegistry.isValidated(grantee, HealthRegistry.Role.Doctor)
            && !healthRegistry.isValidated(grantee, HealthRegistry.Role.Lab)
        ) {
            revert InvalidGrantee();
        }
        if (
            categoriesMask == 0
            || (categoriesMask & ~VALID_CATEGORIES_MASK) != 0
        ) {
            revert InvalidCategories();
        }
        if (
            permissions == 0
            || (permissions & ~VALID_PERMISSIONS_MASK) != 0
        ) {
            revert InvalidPermissions();
        }
        if (expiresAt <= block.timestamp) revert InvalidExpiration();

        uint256 grantId = ++_grantCount;
        grants[grantId] = Grant({
            id: grantId,
            patient: msg.sender,
            grantee: grantee,
            categoriesMask: categoriesMask,
            permissions: permissions,
            createdAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            revoked: false
        });
        patientGrantIds[msg.sender].push(grantId);

        for (uint256 i = 0; i < recordIds.length; i++) {
            uint256 recordId = recordIds[i];
            if (grantRecordScope[grantId][recordId]) revert DuplicateRecordId();

            MedicalRecords.Record memory record = medicalRecords.getRecord(recordId);
            uint8 recordCategoryBit = uint8(1 << uint8(record.category));
            if (
                record.id != recordId
                || record.patient != msg.sender
                || (categoriesMask & recordCategoryBit) == 0
            ) {
                revert InvalidRecordScope();
            }

            grantRecordScope[grantId][recordId] = true;
            grantRecordIds[grantId].push(recordId);
        }

        emit AccessGranted(
            grantId,
            msg.sender,
            grantee,
            categoriesMask,
            permissions,
            expiresAt
        );
        return grantId;
    }

    function revokeAccess(uint256 grantId) external {
        Grant storage grant = grants[grantId];
        if (grant.id == 0) revert GrantNotFound();
        if (grant.patient != msg.sender) revert UnauthorizedRevocation();
        if (grant.revoked) revert GrantAlreadyRevoked();

        grant.revoked = true;
        emit AccessRevoked(grantId, msg.sender);
    }

    function getGrant(uint256 grantId) external view returns (Grant memory) {
        Grant memory grant = grants[grantId];
        if (grant.id == 0) revert GrantNotFound();
        return grant;
    }

    function getGrantRecordIds(uint256 grantId) external view returns (uint256[] memory) {
        if (grants[grantId].id == 0) revert GrantNotFound();
        return grantRecordIds[grantId];
    }

    function isGrantActive(uint256 grantId) public view returns (bool) {
        Grant memory grant = grants[grantId];
        return grant.id != 0 && !grant.revoked && block.timestamp < grant.expiresAt;
    }

    function checkAccess(
        uint256 grantId,
        address grantee,
        uint256 recordId,
        Category category,
        uint8 permission
    ) external view returns (bool) {
        Grant memory grant = grants[grantId];
        if (
            !isGrantActive(grantId)
            || grant.grantee != grantee
            || !_hasValidatedParticipants(grant.patient, grantee)
            || permission == 0
            || (grant.permissions & permission) != permission
            || !_includesCategory(grant.categoriesMask, category)
        ) {
            return false;
        }

        MedicalRecords.Record memory record = medicalRecords.getRecord(recordId);
        if (
            record.id != recordId
            || record.patient != grant.patient
            || uint8(record.category) != uint8(category)
        ) {
            return false;
        }

        return grantRecordIds[grantId].length == 0 || grantRecordScope[grantId][recordId];
    }

    function hasPermission(
        address patient,
        address grantee,
        Category category,
        uint8 permission
    ) external view returns (bool) {
        if (
            permission == 0
            || (permission & ~VALID_PERMISSIONS_MASK) != 0
        ) {
            return false;
        }

        uint256[] storage ids = patientGrantIds[patient];
        for (uint256 i = 0; i < ids.length; i++) {
            Grant memory grant = grants[ids[i]];
            if (
                grant.grantee == grantee
                && isGrantActive(grant.id)
                && _hasValidatedParticipants(patient, grantee)
                && (grant.permissions & permission) == permission
                && _includesCategory(grant.categoriesMask, category)
            ) {
                if (grantRecordIds[grant.id].length == 0) return true;
                for (uint256 j = 0; j < grantRecordIds[grant.id].length; j++) {
                    MedicalRecords.Record memory record =
                        medicalRecords.getRecord(grantRecordIds[grant.id][j]);
                    if (uint8(record.category) == uint8(category)) return true;
                }
            }
        }
        return false;
    }

    function _includesCategory(uint8 categoriesMask, Category category) private pure returns (bool) {
        return (categoriesMask & uint8(1 << uint8(category))) != 0;
    }

    function _hasValidatedParticipants(address patient, address grantee) private view returns (bool) {
        return healthRegistry.isValidated(patient, HealthRegistry.Role.Patient)
            && (
                healthRegistry.isValidated(grantee, HealthRegistry.Role.Doctor)
                || healthRegistry.isValidated(grantee, HealthRegistry.Role.Lab)
            );
    }
}
