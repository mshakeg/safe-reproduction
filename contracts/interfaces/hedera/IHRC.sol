// SPDX-License-Identifier: GPL-2.0-or-later
pragma solidity >=0.5.0;

// added this interface explicitly instead of importing from hedera-smart-contracts to avoid issue with solidity compiler versions
// i.e. this codebase uses 0.7.6 and hedera-smart-contracts uses 0.8+
interface IHRC {
    function associate() external returns (uint256 responseCode);

    function dissociate() external returns (uint256 responseCode);

    function isAssociated() external view returns (bool associated);
}
