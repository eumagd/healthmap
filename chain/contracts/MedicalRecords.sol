// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthRegistry.sol";

interface IAccessGrants {
    function healthRegistry() external view returns (address);
    function medicalRecords() external view returns (address);
    function hasPermission(
        address patient,
        address grantee,
        uint8 category,
        uint8 permission
    ) external view returns (bool);
}

contract MedicalRecords {
    enum Category { Exam, Diagnosis, Prescription }

    uint8 private constant WRITE_PERMISSION = 2;

    struct Record {
        uint256 id;
        address patient;
        address author;
        Category category;
        bytes32 contentHash;
        string storageRef;
        uint64 createdAt;
        uint256 replaces;
        bool superseded;
    }

    HealthRegistry public immutable healthRegistry;
    IAccessGrants public accessGrants;

    mapping(uint256 => Record) private records;
    mapping(address => uint256[]) private patientRecordIds;

    uint256 private _recordCount;

    event RecordAdded(
        uint256 indexed id,
        address indexed patient,
        address indexed author,
        Category category,
        bytes32 contentHash,
        string storageRef,
        uint64 createdAt,
        uint256 replaces
    );
    event RecordCorrected(uint256 indexed originalId, uint256 indexed correctionId);
    event AccessGrantsConfigured(address indexed accessGrants);

    error InvalidRegistry();
    error InvalidPatient();
    error InvalidAuthor();
    error InvalidHash();
    error InvalidStorageRef();
    error RecordNotFound();
    error RecordAlreadySuperseded();
    error UnauthorizedConfiguration();
    error InvalidAccessGrants();
    error AccessGrantsNotConfigured();
    error InvalidCategory();
    error AccessDenied();

    constructor(address registryAddress) {
        if (registryAddress == address(0)) revert InvalidRegistry();
        healthRegistry = HealthRegistry(registryAddress);
    }

    function setAccessGrants(address grantsAddress) external {
        if (msg.sender != healthRegistry.owner()) revert UnauthorizedConfiguration();
        if (address(accessGrants) != address(0)) revert InvalidAccessGrants();
        if (grantsAddress.code.length == 0) revert InvalidAccessGrants();

        IAccessGrants grants = IAccessGrants(grantsAddress);
        if (
            grants.healthRegistry() != address(healthRegistry)
            || grants.medicalRecords() != address(this)
        ) {
            revert InvalidAccessGrants();
        }

        accessGrants = grants;
        emit AccessGrantsConfigured(grantsAddress);
    }

    function addRecord(
        address patient,
        Category category,
        bytes32 contentHash,
        string calldata storageRef
    ) external returns (uint256) {
        if (!healthRegistry.isValidated(patient, HealthRegistry.Role.Patient)) {
            revert InvalidPatient();
        }
        _requireAuthorPermission(patient, msg.sender, category);
        if (contentHash == bytes32(0)) revert InvalidHash();
        if (bytes(storageRef).length == 0) revert InvalidStorageRef();

        return _createRecord(patient, msg.sender, category, contentHash, storageRef, 0);
    }

    function correctRecord(
        uint256 recordId,
        bytes32 contentHash,
        string calldata storageRef
    ) external returns (uint256) {
        Record storage original = records[recordId];
        if (original.id == 0) revert RecordNotFound();
        if (original.author != msg.sender) revert InvalidAuthor();
        _requireAuthorPermission(original.patient, msg.sender, original.category);
        if (original.superseded) revert RecordAlreadySuperseded();
        if (contentHash == bytes32(0)) revert InvalidHash();
        if (bytes(storageRef).length == 0) revert InvalidStorageRef();

        original.superseded = true;

        uint256 correctionId = _createRecord(
            original.patient,
            msg.sender,
            original.category,
            contentHash,
            storageRef,
            recordId
        );

        emit RecordCorrected(recordId, correctionId);
        return correctionId;
    }

    function getRecord(uint256 recordId) external view returns (Record memory) {
        return records[recordId];
    }

    function getPatientRecordIds(address patient) external view returns (uint256[] memory) {
        return patientRecordIds[patient];
    }

    function recordCount() external view returns (uint256) {
        return _recordCount;
    }

    function _createRecord(
        address patient,
        address author,
        Category category,
        bytes32 contentHash,
        string calldata storageRef,
        uint256 replaces
    ) private returns (uint256) {
        uint256 recordId = ++_recordCount;
        uint64 createdAt = uint64(block.timestamp);

        records[recordId] = Record({
            id: recordId,
            patient: patient,
            author: author,
            category: category,
            contentHash: contentHash,
            storageRef: storageRef,
            createdAt: createdAt,
            replaces: replaces,
            superseded: false
        });
        patientRecordIds[patient].push(recordId);

        emit RecordAdded(
            recordId,
            patient,
            author,
            category,
            contentHash,
            storageRef,
            createdAt,
            replaces
        );
        return recordId;
    }

    function _requireAuthorPermission(
        address patient,
        address author,
        Category category
    ) private view {
        bool isDoctor = healthRegistry.isValidated(author, HealthRegistry.Role.Doctor);
        bool isLab = healthRegistry.isValidated(author, HealthRegistry.Role.Lab);
        if (!isDoctor && !isLab) revert InvalidAuthor();
        if ((isDoctor && category == Category.Exam) || (isLab && category != Category.Exam)) {
            revert InvalidCategory();
        }

        if (isDoctor) {
            if (address(accessGrants) == address(0)) revert AccessGrantsNotConfigured();
            if (!accessGrants.hasPermission(patient, author, uint8(category), WRITE_PERMISSION)) {
                revert AccessDenied();
            }
        }
    }
}
