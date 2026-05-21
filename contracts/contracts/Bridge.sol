// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import "./WrappedToken.sol";

/**
 * @title Bridge
 * @dev Cross-chain bridge contract supporting lock/unlock on the source chain
 *      and mint/burn on the destination chain. Uses a multi-signature validator
 *      quorum for cross-chain verification.
 */
contract Bridge is Ownable, Pausable {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ──────────────────────────── Events ────────────────────────────
    event TokensLocked(
        address indexed token,
        address indexed sender,
        address recipient,
        uint256 amount,
        uint256 nonce
    );

    event TokensMinted(
        address indexed token,
        address indexed recipient,
        uint256 amount,
        uint256 nonce
    );

    event TokensBurned(
        address indexed token,
        address indexed sender,
        address recipient,
        uint256 amount,
        uint256 nonce
    );

    event TokensUnlocked(
        address indexed token,
        address indexed recipient,
        uint256 amount,
        uint256 nonce
    );

    event ValidatorAdded(address indexed validator);
    event ValidatorRemoved(address indexed validator);

    // ──────────────────────────── State ─────────────────────────────
    uint256 public nonce;
    uint256 public quorumRequired;

    mapping(address => bool) public validators;
    uint256 public validatorCount;

    // Tracks consumed nonces to prevent replay attacks
    mapping(uint256 => bool) public processedNonces;

    // ──────────────────────────── Constructor ───────────────────────
    constructor(
        address[] memory _validators,
        uint256 _quorumRequired
    ) Ownable(msg.sender) {
        require(_validators.length >= _quorumRequired, "Bridge: not enough validators for quorum");
        require(_quorumRequired > 0, "Bridge: quorum must be > 0");

        for (uint256 i = 0; i < _validators.length; i++) {
            require(_validators[i] != address(0), "Bridge: zero address validator");
            require(!validators[_validators[i]], "Bridge: duplicate validator");
            validators[_validators[i]] = true;
        }
        validatorCount = _validators.length;
        quorumRequired = _quorumRequired;
    }

    // ─────────────────── Validator Management ──────────────────────

    function addValidator(address validator) external onlyOwner {
        require(validator != address(0), "Bridge: zero address");
        require(!validators[validator], "Bridge: already a validator");
        validators[validator] = true;
        validatorCount++;
        emit ValidatorAdded(validator);
    }

    function removeValidator(address validator) external onlyOwner {
        require(validators[validator], "Bridge: not a validator");
        require(validatorCount - 1 >= quorumRequired, "Bridge: would break quorum");
        validators[validator] = false;
        validatorCount--;
        emit ValidatorRemoved(validator);
    }

    function isValidator(address account) external view returns (bool) {
        return validators[account];
    }

    // ────────────────── Source Chain: Lock / Unlock ─────────────────

    /**
     * @dev Lock ERC-20 tokens on the source chain for bridging.
     * @param token The ERC-20 token address to lock.
     * @param amount The amount to lock.
     * @param recipient The address to receive wrapped tokens on the destination chain.
     */
    function lock(
        address token,
        uint256 amount,
        address recipient
    ) external whenNotPaused {
        require(amount > 0, "Bridge: amount must be > 0");
        require(recipient != address(0), "Bridge: zero recipient");

        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);

        uint256 currentNonce = nonce;
        nonce++;

        emit TokensLocked(token, msg.sender, recipient, amount, currentNonce);
    }

    /**
     * @dev Unlock native tokens on the source chain after burn on destination.
     *      Requires a quorum of validator signatures.
     */
    function unlock(
        bytes[] memory signatures,
        address token,
        address recipient,
        uint256 amount,
        uint256 _nonce
    ) external whenNotPaused {
        require(!processedNonces[_nonce], "Bridge: nonce already processed");
        require(amount > 0, "Bridge: amount must be > 0");
        require(recipient != address(0), "Bridge: zero recipient");

        bytes32 messageHash = keccak256(
            abi.encodePacked(token, recipient, amount, _nonce, block.chainid)
        );
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        _verifySignatures(ethSignedHash, signatures);

        processedNonces[_nonce] = true;

        IERC20(token).safeTransfer(recipient, amount);

        emit TokensUnlocked(token, recipient, amount, _nonce);
    }

    // ──────────────── Destination Chain: Mint / Burn ────────────────

    /**
     * @dev Mint wrapped tokens on the destination chain.
     *      Requires a quorum of validator signatures.
     */
    function mint(
        bytes[] memory signatures,
        address token,
        address recipient,
        uint256 amount,
        uint256 _nonce
    ) external whenNotPaused {
        require(!processedNonces[_nonce], "Bridge: nonce already processed");
        require(amount > 0, "Bridge: amount must be > 0");
        require(recipient != address(0), "Bridge: zero recipient");

        bytes32 messageHash = keccak256(
            abi.encodePacked(token, recipient, amount, _nonce, block.chainid)
        );
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        _verifySignatures(ethSignedHash, signatures);

        processedNonces[_nonce] = true;

        WrappedToken(token).mint(recipient, amount);

        emit TokensMinted(token, recipient, amount, _nonce);
    }

    /**
     * @dev Burn wrapped tokens on the destination chain for bridging back.
     */
    function burn(
        address wrappedToken,
        uint256 amount,
        address recipient
    ) external whenNotPaused {
        require(amount > 0, "Bridge: amount must be > 0");
        require(recipient != address(0), "Bridge: zero recipient");

        // Transfer wrapped tokens from user to bridge, then burn them
        IERC20(wrappedToken).safeTransferFrom(msg.sender, address(this), amount);
        WrappedToken(wrappedToken).burn(address(this), amount);

        uint256 currentNonce = nonce;
        nonce++;

        emit TokensBurned(wrappedToken, msg.sender, recipient, amount, currentNonce);
    }

    // ──────────────────────── Pausable ──────────────────────────────

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ──────────────────────── Internal ──────────────────────────────

    function _verifySignatures(
        bytes32 ethSignedHash,
        bytes[] memory signatures
    ) internal view {
        require(signatures.length >= quorumRequired, "Bridge: not enough signatures");

        address[] memory signers = new address[](signatures.length);
        uint256 validCount = 0;

        for (uint256 i = 0; i < signatures.length; i++) {
            address recovered = ethSignedHash.recover(signatures[i]);
            require(validators[recovered], "Bridge: invalid validator signature");

            // Ensure no duplicate signers
            for (uint256 j = 0; j < validCount; j++) {
                require(signers[j] != recovered, "Bridge: duplicate signature");
            }

            signers[validCount] = recovered;
            validCount++;
        }

        require(validCount >= quorumRequired, "Bridge: quorum not reached");
    }
}
