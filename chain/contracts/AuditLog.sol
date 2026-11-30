// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract AuditLog {
    enum Action { RecordAdded, RecordCorrected, AccessGranted, AccessRevoked, RecordAccessed }

    mapping(address => bool) public isWriter;

    event AuditEntry(address indexed patient, address indexed actor, Action action, uint256 refId, uint256 timestamp);

    event WriterSet(address indexed writer);

    function setWriter(address writer) external {
        isWriter[writer] = true;
        emit WriterSet(writer);
    }

    function record(address patient, address actor, Action action, uint256 refId) external {
        require(isWriter[msg.sender], "Unauthorized writer");
        emit AuditEntry(patient, actor, action, refId, block.timestamp);
    }
}
