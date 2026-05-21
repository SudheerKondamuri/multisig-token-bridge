import { expect } from "chai";
import { ethers } from "hardhat";
import { Bridge, WrappedToken, TestToken } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { Wallet } from "ethers";

describe("Cross-Chain Bridge", function () {
  let sourceBridge: Bridge;
  let destBridge: Bridge;
  let testToken: TestToken;
  let wrappedToken: WrappedToken;
  let owner: HardhatEthersSigner;
  let user: HardhatEthersSigner;
  let nonOwner: HardhatEthersSigner;
  let validatorWallets: Wallet[];
  let validatorAddresses: string[];
  const QUORUM = 3;
  const INITIAL_SUPPLY = ethers.parseEther("1000000");
  const BRIDGE_AMOUNT = ethers.parseEther("100");

  beforeEach(async function () {
    [owner, user, nonOwner] = await ethers.getSigners();

    // Create 5 validator wallets
    validatorWallets = Array.from({ length: 5 }, () => ethers.Wallet.createRandom());
    validatorAddresses = validatorWallets.map((w) => w.address);

    // Deploy source bridge
    const BridgeFactory = await ethers.getContractFactory("Bridge");
    sourceBridge = await BridgeFactory.deploy(validatorAddresses, QUORUM);
    await sourceBridge.waitForDeployment();

    // Deploy test token and give some to user
    const TestTokenFactory = await ethers.getContractFactory("TestToken");
    testToken = await TestTokenFactory.deploy("Test Token", "TT", INITIAL_SUPPLY);
    await testToken.waitForDeployment();
    await testToken.transfer(user.address, ethers.parseEther("10000"));

    // Deploy destination bridge
    destBridge = await BridgeFactory.deploy(validatorAddresses, QUORUM);
    await destBridge.waitForDeployment();

    // Deploy wrapped token with dest bridge as minter
    const WrappedTokenFactory = await ethers.getContractFactory("WrappedToken");
    wrappedToken = await WrappedTokenFactory.deploy(
      "Wrapped Test Token",
      "wTT",
      18,
      await destBridge.getAddress()
    );
    await wrappedToken.waitForDeployment();
  });

  // ═══════════════════════════════════════════════════════════════
  // Helper: Generate validator signatures
  // ═══════════════════════════════════════════════════════════════
  async function generateSignatures(
    token: string,
    recipient: string,
    amount: bigint,
    nonce: bigint,
    chainId: bigint,
    count: number = QUORUM
  ): Promise<string[]> {
    const messageHash = ethers.solidityPackedKeccak256(
      ["address", "address", "uint256", "uint256", "uint256"],
      [token, recipient, amount, nonce, chainId]
    );
    const messageBytes = ethers.getBytes(messageHash);

    const signatures: string[] = [];
    for (let i = 0; i < count; i++) {
      const sig = await validatorWallets[i].signMessage(messageBytes);
      signatures.push(sig);
    }
    return signatures;
  }

  // ═══════════════════════════════════════════════════════════════
  // req-source-lock (Requirement 4)
  // ═══════════════════════════════════════════════════════════════
  describe("Source Chain: Lock", function () {
    it("should lock tokens and emit TokensLocked", async function () {
      const bridgeAddr = await sourceBridge.getAddress();
      const tokenAddr = await testToken.getAddress();

      // Approve and lock
      await testToken.connect(user).approve(bridgeAddr, BRIDGE_AMOUNT);

      await expect(
        sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address)
      )
        .to.emit(sourceBridge, "TokensLocked")
        .withArgs(tokenAddr, user.address, user.address, BRIDGE_AMOUNT, 0);

      // Verify balances
      expect(await testToken.balanceOf(bridgeAddr)).to.equal(BRIDGE_AMOUNT);
    });

    it("should revert if amount is 0", async function () {
      const tokenAddr = await testToken.getAddress();
      await expect(
        sourceBridge.connect(user).lock(tokenAddr, 0, user.address)
      ).to.be.revertedWith("Bridge: amount must be > 0");
    });

    it("should revert if recipient is zero address", async function () {
      const tokenAddr = await testToken.getAddress();
      await expect(
        sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, ethers.ZeroAddress)
      ).to.be.revertedWith("Bridge: zero recipient");
    });

    it("should increment nonce after each lock", async function () {
      const bridgeAddr = await sourceBridge.getAddress();
      const tokenAddr = await testToken.getAddress();

      await testToken.connect(user).approve(bridgeAddr, BRIDGE_AMOUNT * 2n);

      await sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address);
      expect(await sourceBridge.nonce()).to.equal(1);

      await sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address);
      expect(await sourceBridge.nonce()).to.equal(2);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-dest-wrapped-token (Requirement 5)
  // ═══════════════════════════════════════════════════════════════
  describe("Wrapped Token", function () {
    it("should only allow bridge to mint", async function () {
      await expect(
        wrappedToken.connect(user).mint(user.address, BRIDGE_AMOUNT)
      ).to.be.reverted;
    });

    it("should only allow bridge to burn", async function () {
      await expect(
        wrappedToken.connect(user).burn(user.address, BRIDGE_AMOUNT)
      ).to.be.reverted;
    });

    it("bridge contract should have MINTER_ROLE", async function () {
      const MINTER_ROLE = await wrappedToken.MINTER_ROLE();
      const bridgeAddr = await destBridge.getAddress();
      expect(await wrappedToken.hasRole(MINTER_ROLE, bridgeAddr)).to.be.true;
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-dest-mint (Requirement 6)
  // ═══════════════════════════════════════════════════════════════
  describe("Destination Chain: Mint", function () {
    it("should mint wrapped tokens with valid signatures", async function () {
      const wrappedAddr = await wrappedToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const signatures = await generateSignatures(
        wrappedAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId
      );

      await expect(
        destBridge.mint(signatures, wrappedAddr, user.address, BRIDGE_AMOUNT, 0)
      )
        .to.emit(destBridge, "TokensMinted")
        .withArgs(wrappedAddr, user.address, BRIDGE_AMOUNT, 0);

      expect(await wrappedToken.balanceOf(user.address)).to.equal(BRIDGE_AMOUNT);
    });

    it("should revert on replay (same nonce)", async function () {
      const wrappedAddr = await wrappedToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const signatures = await generateSignatures(
        wrappedAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId
      );

      await destBridge.mint(signatures, wrappedAddr, user.address, BRIDGE_AMOUNT, 0);

      await expect(
        destBridge.mint(signatures, wrappedAddr, user.address, BRIDGE_AMOUNT, 0)
      ).to.be.revertedWith("Bridge: nonce already processed");
    });

    it("should revert with insufficient signatures", async function () {
      const wrappedAddr = await wrappedToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const signatures = await generateSignatures(
        wrappedAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId,
        2 // less than quorum
      );

      await expect(
        destBridge.mint(signatures, wrappedAddr, user.address, BRIDGE_AMOUNT, 0)
      ).to.be.revertedWith("Bridge: not enough signatures");
    });

    it("should revert with invalid validator signature", async function () {
      const wrappedAddr = await wrappedToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      // Use random wallets (not validators)
      const fakeWallets = Array.from({ length: 3 }, () => ethers.Wallet.createRandom());
      const messageHash = ethers.solidityPackedKeccak256(
        ["address", "address", "uint256", "uint256", "uint256"],
        [wrappedAddr, user.address, BRIDGE_AMOUNT, 0n, chainId]
      );
      const messageBytes = ethers.getBytes(messageHash);
      const fakeSigs = await Promise.all(
        fakeWallets.map((w) => w.signMessage(messageBytes))
      );

      await expect(
        destBridge.mint(fakeSigs, wrappedAddr, user.address, BRIDGE_AMOUNT, 0)
      ).to.be.revertedWith("Bridge: invalid validator signature");
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-dest-burn (Requirement 7)
  // ═══════════════════════════════════════════════════════════════
  describe("Destination Chain: Burn", function () {
    beforeEach(async function () {
      // First mint some wrapped tokens to the user
      const wrappedAddr = await wrappedToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const signatures = await generateSignatures(
        wrappedAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId
      );
      await destBridge.mint(signatures, wrappedAddr, user.address, BRIDGE_AMOUNT, 0);
    });

    it("should burn wrapped tokens and emit TokensBurned", async function () {
      const wrappedAddr = await wrappedToken.getAddress();
      const destBridgeAddr = await destBridge.getAddress();

      // Approve bridge to spend wrapped tokens
      await wrappedToken.connect(user).approve(destBridgeAddr, BRIDGE_AMOUNT);

      await expect(
        destBridge.connect(user).burn(wrappedAddr, BRIDGE_AMOUNT, user.address)
      )
        .to.emit(destBridge, "TokensBurned")
        .withArgs(wrappedAddr, user.address, user.address, BRIDGE_AMOUNT, 0);

      expect(await wrappedToken.balanceOf(user.address)).to.equal(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-source-unlock (Requirement 8)
  // ═══════════════════════════════════════════════════════════════
  describe("Source Chain: Unlock", function () {
    beforeEach(async function () {
      // Lock tokens first
      const bridgeAddr = await sourceBridge.getAddress();
      const tokenAddr = await testToken.getAddress();

      await testToken.connect(user).approve(bridgeAddr, BRIDGE_AMOUNT);
      await sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address);
    });

    it("should unlock tokens with valid signatures", async function () {
      const tokenAddr = await testToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const balanceBefore = await testToken.balanceOf(user.address);

      const signatures = await generateSignatures(
        tokenAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId
      );

      await expect(
        sourceBridge.unlock(signatures, tokenAddr, user.address, BRIDGE_AMOUNT, 0)
      )
        .to.emit(sourceBridge, "TokensUnlocked")
        .withArgs(tokenAddr, user.address, BRIDGE_AMOUNT, 0);

      const balanceAfter = await testToken.balanceOf(user.address);
      expect(balanceAfter - balanceBefore).to.equal(BRIDGE_AMOUNT);
    });

    it("should revert on replay (same nonce)", async function () {
      const tokenAddr = await testToken.getAddress();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      const signatures = await generateSignatures(
        tokenAddr,
        user.address,
        BRIDGE_AMOUNT,
        0n,
        chainId
      );

      await sourceBridge.unlock(signatures, tokenAddr, user.address, BRIDGE_AMOUNT, 0);

      await expect(
        sourceBridge.unlock(signatures, tokenAddr, user.address, BRIDGE_AMOUNT, 0)
      ).to.be.revertedWith("Bridge: nonce already processed");
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-pausable (Requirement 9)
  // ═══════════════════════════════════════════════════════════════
  describe("Pausable", function () {
    it("should pause and prevent lock", async function () {
      const tokenAddr = await testToken.getAddress();

      await sourceBridge.pause();
      expect(await sourceBridge.paused()).to.be.true;

      await expect(
        sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address)
      ).to.be.reverted;
    });

    it("should unpause and allow lock", async function () {
      const tokenAddr = await testToken.getAddress();
      const bridgeAddr = await sourceBridge.getAddress();

      await sourceBridge.pause();
      await sourceBridge.unpause();
      expect(await sourceBridge.paused()).to.be.false;

      await testToken.connect(user).approve(bridgeAddr, BRIDGE_AMOUNT);
      await expect(
        sourceBridge.connect(user).lock(tokenAddr, BRIDGE_AMOUNT, user.address)
      ).to.not.be.reverted;
    });

    it("should only allow owner to pause", async function () {
      await expect(sourceBridge.connect(nonOwner).pause()).to.be.reverted;
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // req-validator-management (Requirement 10)
  // ═══════════════════════════════════════════════════════════════
  describe("Validator Management", function () {
    it("should report false for non-validator", async function () {
      expect(await destBridge.isValidator(nonOwner.address)).to.be.false;
    });

    it("should add a validator", async function () {
      await destBridge.addValidator(nonOwner.address);
      expect(await destBridge.isValidator(nonOwner.address)).to.be.true;
    });

    it("should remove a validator", async function () {
      // Add extra validators to maintain quorum
      await destBridge.addValidator(nonOwner.address);
      await destBridge.removeValidator(nonOwner.address);
      expect(await destBridge.isValidator(nonOwner.address)).to.be.false;
    });

    it("should revert addValidator from non-owner", async function () {
      await expect(
        destBridge.connect(nonOwner).addValidator(user.address)
      ).to.be.reverted;
    });

    it("should revert removeValidator if it would break quorum", async function () {
      // Validators = 5, quorum = 3. Removing 3 would make it 2 < 3.
      await destBridge.removeValidator(validatorAddresses[0]);
      await destBridge.removeValidator(validatorAddresses[1]);
      // Now 3 validators, quorum 3 — removing one more should fail
      await expect(
        destBridge.removeValidator(validatorAddresses[2])
      ).to.be.revertedWith("Bridge: would break quorum");
    });
  });
});
