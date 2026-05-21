import { ethers } from "hardhat";

/**
 * Deploy contracts to the destination chain:
 *   1. Bridge (with validators)
 *   2. WrappedToken (with bridge as minter)
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying destination chain contracts with:", deployer.address);

  // Parse validator addresses from private keys
  const validatorKeys = (process.env.VALIDATOR_PRIVATE_KEYS || "").split(",").filter(Boolean);
  const validatorAddresses = validatorKeys.map(
    (key) => new ethers.Wallet(key.trim()).address
  );

  console.log("Validator addresses:", validatorAddresses);

  // Deploy Bridge with 3-of-5 quorum
  const quorum = Math.min(3, validatorAddresses.length);
  const Bridge = await ethers.getContractFactory("Bridge");
  const bridge = await Bridge.deploy(validatorAddresses, quorum);
  await bridge.waitForDeployment();
  const bridgeAddr = await bridge.getAddress();
  console.log("Destination Bridge deployed to:", bridgeAddr);

  // Deploy WrappedToken with bridge as sole minter
  const WrappedToken = await ethers.getContractFactory("WrappedToken");
  const wrappedToken = await WrappedToken.deploy(
    "Wrapped Bridge Test Token",
    "wBTT",
    18,
    bridgeAddr
  );
  await wrappedToken.waitForDeployment();
  const wrappedTokenAddr = await wrappedToken.getAddress();
  console.log("WrappedToken deployed to:", wrappedTokenAddr);

  console.log("\n--- Destination Chain Deployment Summary ---");
  console.log(`Dest Bridge:   ${bridgeAddr}`);
  console.log(`WrappedToken:  ${wrappedTokenAddr}`);
  console.log(`Quorum:        ${quorum}/${validatorAddresses.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
