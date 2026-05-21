import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config({ path: "../.env" });

const DEPLOYER_PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY || "0x0000000000000000000000000000000000000000000000000000000000000001";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      evmVersion: "cancun",
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    sourceChain: {
      url: process.env.SOURCE_CHAIN_RPC_URL || "",
      accounts: [DEPLOYER_PRIVATE_KEY],
      chainId: Number(process.env.SOURCE_CHAIN_ID) || 11155111,
    },
    destinationChain: {
      url: process.env.DESTINATION_CHAIN_RPC_URL || "",
      accounts: [DEPLOYER_PRIVATE_KEY],
      chainId: Number(process.env.DESTINATION_CHAIN_ID) || 80002,
    },
    docker: {
      url: process.env.HARDHAT_RPC_URL || "http://hardhat:8545",
      chainId: 31337,
    },
  },
};

export default config;
