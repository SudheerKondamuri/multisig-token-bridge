import { ethers } from "hardhat";
import * as fs from "fs";

/**
 * Deploy all contracts to the local Hardhat node inside Docker.
 * Writes deployed addresses to /shared/addresses.json for other services.
 */
async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with:", deployer.address);

  // Hardhat default accounts 1-5 as validators
  const validatorKeys = [
    "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
    "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
    "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
    "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
    "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  ];
  const validatorAddresses = validatorKeys.map((k) => new ethers.Wallet(k).address);

  // 1. Deploy TestToken
  const TestToken = await ethers.getContractFactory("TestToken");
  const testToken = await TestToken.deploy("Bridge Test Token", "BTT", ethers.parseEther("1000000"));
  await testToken.waitForDeployment();
  console.log("TestToken:", await testToken.getAddress());

  // 2. Deploy Source Bridge (3-of-5 quorum)
  const Bridge = await ethers.getContractFactory("Bridge");
  const sourceBridge = await Bridge.deploy(validatorAddresses, 3);
  await sourceBridge.waitForDeployment();
  console.log("Source Bridge:", await sourceBridge.getAddress());

  // 3. Deploy Destination Bridge
  const destBridge = await Bridge.deploy(validatorAddresses, 3);
  await destBridge.waitForDeployment();
  console.log("Dest Bridge:", await destBridge.getAddress());

  // 4. Deploy WrappedToken with dest bridge as minter
  const WrappedToken = await ethers.getContractFactory("WrappedToken");
  const wrappedToken = await WrappedToken.deploy("Wrapped BTT", "wBTT", 18, await destBridge.getAddress());
  await wrappedToken.waitForDeployment();
  console.log("WrappedToken:", await wrappedToken.getAddress());

  // 5. Transfer some test tokens to account #6 (user) for testing
  const userAddress = "0x14dc79964da2c08da15fd353d30d9e8e0bfa3b18"; // Hardhat account #3
  await testToken.transfer(userAddress, ethers.parseEther("10000"));
  console.log("Transferred 10000 BTT to test user:", userAddress);

  // Write output for other services
  const output = {
    testTokenAddress: await testToken.getAddress(),
    sourceBridgeAddress: await sourceBridge.getAddress(),
    destBridgeAddress: await destBridge.getAddress(),
    wrappedTokenAddress: await wrappedToken.getAddress(),
    validatorKeys: validatorKeys.join(","),
    deployerAddress: deployer.address,
    chainId: 31337,
    rpcUrl: "http://hardhat:8545",
  };

  fs.mkdirSync("/shared", { recursive: true });
  fs.writeFileSync("/shared/addresses.json", JSON.stringify(output, null, 2));
  console.log("\nDeploy output written to /shared/addresses.json");
  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
