// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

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

    function addRecord(address, Category, bytes32, string calldata) external pure returns (uint256) {
        revert("Not implemented");
    }

    function correctRecord(uint256, bytes32, string calldata) external pure returns (uint256) {
        revert("Not implemented");
    }

    function getRecord(uint256) external pure returns (Record memory record) {
        return record;
    }

    function getPatientRecordIds(address) external pure returns (uint256[] memory ids) {
        return ids;
    }

    function recordCount() external pure returns (uint256) {
        return 0;
    }
}
