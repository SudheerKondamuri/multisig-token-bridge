import { ethers } from "hardhat";

/**
 * Deploy contracts to the source chain:
 *   1. TestToken (for testing purposes)
 *   2. Bridge (with validators)
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying source chain contracts with:", deployer.address);

  // Parse validator addresses from private keys
  const validatorKeys = (process.env.VALIDATOR_PRIVATE_KEYS || "").split(",").filter(Boolean);
  const validatorAddresses = validatorKeys.map(
    (key) => new ethers.Wallet(key.trim()).address
  );

  console.log("Validator addresses:", validatorAddresses);

  // Deploy TestToken with 1,000,000 supply
  const TestToken = await ethers.getContractFactory("TestToken");
  const testToken = await TestToken.deploy("Bridge Test Token", "BTT", ethers.parseEther("1000000"));
  await testToken.waitForDeployment();
  const testTokenAddr = await testToken.getAddress();
  console.log("TestToken deployed to:", testTokenAddr);

  // Deploy Bridge with 3-of-5 quorum
  const quorum = Math.min(3, validatorAddresses.length);
  const Bridge = await ethers.getContractFactory("Bridge");
  const bridge = await Bridge.deploy(validatorAddresses, quorum);
  await bridge.waitForDeployment();
  const bridgeAddr = await bridge.getAddress();
  console.log("Source Bridge deployed to:", bridgeAddr);

  console.log("\n--- Source Chain Deployment Summary ---");
  console.log(`TestToken:     ${testTokenAddr}`);
  console.log(`Source Bridge: ${bridgeAddr}`);
  console.log(`Quorum:        ${quorum}/${validatorAddresses.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
