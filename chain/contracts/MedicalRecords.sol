// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthRegistry.sol";
import "./HealthTypes.sol";
import "./IAccessGrants.sol";
import "./AuditLog.sol";

contract MedicalRecords {
    struct Record {
        uint256 id;
        address patient;
        address author;
        HealthTypes.Category category;
        bytes32 contentHash;
        string storageRef;
        uint64 createdAt;
        uint256 replaces;
        bool superseded;
    }

    uint8 private constant WRITE = 2;

    HealthRegistry public immutable healthRegistry;
    IAccessGrants public immutable accessGrants;
    AuditLog public immutable auditLog;

    mapping(uint256 => Record) private records;
    mapping(address => uint256[]) private patientRecordIds;

    uint256 private _recordCount;

    event RecordAdded(
        uint256 indexed id,
        address indexed patient,
        address indexed author,
        HealthTypes.Category category,
        bytes32 contentHash,
        string storageRef,
        uint64 createdAt,
        uint256 replaces
    );
    event RecordCorrected(uint256 indexed originalId, uint256 indexed correctionId);

    error InvalidRegistry();
    error InvalidAccessGrants();
    error InvalidAuditLog();
    error InvalidPatient();
    error InvalidAuthor();
    error InvalidCategory();
    error MissingWritePermission();
    error InvalidHash();
    error InvalidStorageRef();
    error RecordNotFound();
    error RecordAlreadySuperseded();

    constructor(address registryAddress, address accessGrantsAddress, address auditLogAddress) {
        if (registryAddress.code.length == 0) revert InvalidRegistry();
        if (accessGrantsAddress.code.length == 0) revert InvalidAccessGrants();
        if (auditLogAddress.code.length == 0) revert InvalidAuditLog();
        healthRegistry = HealthRegistry(registryAddress);
        accessGrants = IAccessGrants(accessGrantsAddress);
        auditLog = AuditLog(auditLogAddress);
    }

    function addRecord(
        address patient,
        HealthTypes.Category category,
        bytes32 contentHash,
        string calldata storageRef
    ) external returns (uint256) {
        _requireWriteAuthorization(patient, msg.sender, category);
        if (contentHash == bytes32(0)) revert InvalidHash();
        if (bytes(storageRef).length == 0) revert InvalidStorageRef();

        uint256 recordId = _createRecord(patient, msg.sender, category, contentHash, storageRef, 0);
        auditLog.record(patient, msg.sender, AuditLog.Action.RecordAdded, recordId);
        return recordId;
    }

    function correctRecord(
        uint256 recordId,
        bytes32 contentHash,
        string calldata storageRef
    ) external returns (uint256) {
        Record storage original = records[recordId];
        if (original.id == 0) revert RecordNotFound();
        if (original.author != msg.sender) revert InvalidAuthor();
        if (original.superseded) revert RecordAlreadySuperseded();

        _requireWriteAuthorization(original.patient, msg.sender, original.category);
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
        auditLog.record(
            original.patient,
            msg.sender,
            AuditLog.Action.RecordAdded,
            correctionId
        );
        auditLog.record(
            original.patient,
            msg.sender,
            AuditLog.Action.RecordCorrected,
            correctionId
        );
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

    function _requireWriteAuthorization(
        address patient,
        address author,
        HealthTypes.Category category
    ) private view {
        if (!healthRegistry.isValidated(patient, HealthRegistry.Role.Patient)) {
            revert InvalidPatient();
        }

        if (healthRegistry.isValidated(author, HealthRegistry.Role.Lab)) {
            if (category != HealthTypes.Category.Exam) revert InvalidCategory();
            return;
        }

        if (!healthRegistry.isValidated(author, HealthRegistry.Role.Doctor)) {
            revert InvalidAuthor();
        }
        if (category == HealthTypes.Category.Exam) revert InvalidCategory();
        if (!accessGrants.hasPermission(patient, author, category, WRITE)) {
            revert MissingWritePermission();
        }
    }

    function _createRecord(
        address patient,
        address author,
        HealthTypes.Category category,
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
}
