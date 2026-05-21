import { ethers } from "hardhat";

/**
 * Deploy all contracts locally for development/testing.
 * Simulates both source and destination chain on a single Hardhat network.
 */
async function main() {
  const [deployer, user1] = await ethers.getSigners();
  console.log("Deploying all contracts locally with:", deployer.address);

  // Generate 5 validator wallets
  const validatorWallets = Array.from({ length: 5 }, (_, i) =>
    ethers.Wallet.createRandom()
  );
  const validatorAddresses = validatorWallets.map((w) => w.address);
  console.log("Validators:", validatorAddresses);

  const quorum = 3;

  // ── Source Chain Contracts ──
  const TestToken = await ethers.getContractFactory("TestToken");
  const testToken = await TestToken.deploy("Bridge Test Token", "BTT", ethers.parseEther("1000000"));
  await testToken.waitForDeployment();
  console.log("TestToken:", await testToken.getAddress());

  const BridgeSource = await ethers.getContractFactory("Bridge");
  const sourceBridge = await BridgeSource.deploy(validatorAddresses, quorum);
  await sourceBridge.waitForDeployment();
  console.log("Source Bridge:", await sourceBridge.getAddress());

  // ── Destination Chain Contracts ──
  const BridgeDest = await ethers.getContractFactory("Bridge");
  const destBridge = await BridgeDest.deploy(validatorAddresses, quorum);
  await destBridge.waitForDeployment();
  const destBridgeAddr = await destBridge.getAddress();
  console.log("Dest Bridge:", destBridgeAddr);

  const WrappedToken = await ethers.getContractFactory("WrappedToken");
  const wrappedToken = await WrappedToken.deploy("Wrapped BTT", "wBTT", 18, destBridgeAddr);
  await wrappedToken.waitForDeployment();
  console.log("WrappedToken:", await wrappedToken.getAddress());

  console.log("\nValidator private keys:");
  validatorWallets.forEach((w, i) => console.log(`  V${i + 1}: ${w.privateKey}`));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
