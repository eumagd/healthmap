// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";

contract HealthRegistry is Ownable {
    enum Role { None, Patient, Doctor, Lab }
    enum Status { None, Pending, Validated, Suspended }

    struct Identity {
        Role role;
        Status status;
        bytes32 encPublicKey;
        uint64 registeredAt;
    }

    mapping(address => Identity) private identities;

    event IdentityRegistered(address indexed account, Role role, bytes32 encPublicKey);
    event IdentityValidated(address indexed account);
    event IdentitySuspended(address indexed account);

    error AlreadyRegistered();
    error InvalidRole();
    error InvalidPublicKey();
    error IdentityNotFound();

    constructor() Ownable(msg.sender) {}

    function register(Role role, bytes32 encPublicKey) external {
        if (identities[msg.sender].registeredAt != 0) revert AlreadyRegistered();
        if (role == Role.None) revert InvalidRole();
        if (encPublicKey == bytes32(0)) revert InvalidPublicKey();

        Status status = role == Role.Patient ? Status.Validated : Status.Pending;
        identities[msg.sender] = Identity(role, status, encPublicKey, uint64(block.timestamp));
        emit IdentityRegistered(msg.sender, role, encPublicKey);
    }

    function validate(address account) external onlyOwner {
        Identity storage identity = identities[account];
        if (identity.registeredAt == 0) revert IdentityNotFound();

        identity.status = Status.Validated;
        emit IdentityValidated(account);
    }

    function suspend(address account) external onlyOwner {
        Identity storage identity = identities[account];
        if (identity.registeredAt == 0) revert IdentityNotFound();

        identity.status = Status.Suspended;
        emit IdentitySuspended(account);
    }

    function hasIdentity(address account) external view returns (bool) {
        return identities[account].registeredAt != 0;
    }

    function getIdentity(address account) external view returns (Identity memory) {
        return identities[account];
    }

    function isValidated(address account, Role role) external view returns (bool) {
        Identity memory identity = identities[account];
        return identity.role == role && identity.status == Status.Validated;
    }
}
