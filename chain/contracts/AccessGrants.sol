// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract AccessGrants {
    enum Category { Exam, Diagnosis, Prescription }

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

    function grantAccess(address, uint8, uint8, uint64, uint256[] calldata) external pure returns (uint256) {
        revert("Not implemented");
    }

    function revokeAccess(uint256) external pure {
        revert("Not implemented");
    }

    function getGrant(uint256) external pure returns (Grant memory grant) {
        return grant;
    }

    function getGrantRecordIds(uint256) external pure returns (uint256[] memory ids) {
        return ids;
    }

    function isGrantActive(uint256) external pure returns (bool) {
        return false;
    }

    function checkAccess(uint256, address, uint256, Category, uint8) external pure returns (bool) {
        return false;
    }

    function hasPermission(address, address, Category, uint8) external pure returns (bool) {
        return false;
    }
}
