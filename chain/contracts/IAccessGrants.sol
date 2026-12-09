// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./HealthTypes.sol";

interface IAccessGrants {
    function hasPermission(
        address patient,
        address grantee,
        HealthTypes.Category category,
        uint8 permission
    ) external view returns (bool);
}
