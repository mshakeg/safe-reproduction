// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.5.0;

interface ISimulateTxAccessor {
    enum Operation { Call, DelegateCall }

    function simulate(
        address to,
        uint256 value,
        bytes calldata data,
        Operation operation
    ) external returns (
        uint256 estimate,
        bool success,
        bytes memory returnData
    );
}