// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthRegistry.sol";

contract MedicalRecords {
    enum Category { Exam, Diagnosis, Prescription }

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

    error InvalidRegistry();
    error InvalidPatient();
    error InvalidAuthor();
    error InvalidHash();
    error InvalidStorageRef();
    error RecordNotFound();
    error RecordAlreadySuperseded();

    constructor(address registryAddress) {
        if (registryAddress == address(0)) revert InvalidRegistry();
        healthRegistry = HealthRegistry(registryAddress);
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
        if (
            !healthRegistry.isValidated(msg.sender, HealthRegistry.Role.Doctor)
            && !healthRegistry.isValidated(msg.sender, HealthRegistry.Role.Lab)
        ) {
            revert InvalidAuthor();
        }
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
        if (
            !healthRegistry.isValidated(msg.sender, HealthRegistry.Role.Doctor)
            && !healthRegistry.isValidated(msg.sender, HealthRegistry.Role.Lab)
        ) {
            revert InvalidAuthor();
        }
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
}
