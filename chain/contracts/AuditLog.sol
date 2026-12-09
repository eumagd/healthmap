// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract AuditLog {
    enum Action { RecordAdded, RecordCorrected, AccessGranted, AccessRevoked, RecordAccessed }

    address public immutable owner;
    mapping(address => bool) public isWriter;

    event AuditEntry(address indexed patient, address indexed actor, Action action, uint256 refId, uint256 timestamp);

    event WriterSet(address indexed writer, bool allowed);

    error UnauthorizedOwner();
    error UnauthorizedWriter();

    constructor() {
        owner = msg.sender;
    }

    function setWriter(address writer, bool allowed) external {
        if (msg.sender != owner) revert UnauthorizedOwner();
        isWriter[writer] = allowed;
        emit WriterSet(writer, allowed);
    }

    function record(address patient, address actor, Action action, uint256 refId) external {
        if (!isWriter[msg.sender]) revert UnauthorizedWriter();
        emit AuditEntry(patient, actor, action, refId, block.timestamp);
    }
}
