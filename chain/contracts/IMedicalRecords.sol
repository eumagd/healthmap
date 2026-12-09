// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthTypes.sol";

interface IMedicalRecords {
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

    function getRecord(uint256 recordId) external view returns (Record memory);
}
