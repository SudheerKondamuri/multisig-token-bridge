// Bridge contract ABI (minimal — only what the frontend needs)
export const BRIDGE_ABI = [
  "function lock(address token, uint256 amount, address recipient)",
  "function burn(address wrappedToken, uint256 amount, address recipient)",
  "function paused() view returns (bool)",
  "function nonce() view returns (uint256)",
  "event TokensLocked(address indexed token, address indexed sender, address recipient, uint256 amount, uint256 nonce)",
];

// ERC-20 ABI subset
export const ERC20_ABI = [
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function name() view returns (string)",
];

// Chain display info
export const CHAINS: Record<number, { name: string; shortName: string; icon: string }> = {
  11155111: { name: "Ethereum Sepolia", shortName: "Sepolia", icon: "Ξ" },
  80002: { name: "Polygon Amoy", shortName: "Amoy", icon: "Ⓟ" },
  31337: { name: "Hardhat Local", shortName: "Local", icon: "⟠" },
};

// Relayer API URL — baked in at build time, browser uses this
export const RELAYER_API_URL =
  process.env.NEXT_PUBLIC_RELAYER_API_URL || "http://localhost:3001";

// Dynamic bridge config fetched from relayer at runtime
export interface BridgeConfig {
  sourceChain: {
    chainId: number;
    rpcUrl: string;
    bridgeContractAddress: string;
    tokenContractAddress: string;
  };
  destinationChain: {
    chainId: number;
    rpcUrl: string;
    bridgeContractAddress: string;
    wrappedTokenContractAddress: string;
  };
}

/**
 * Fetch bridge configuration from the relayer service.
 * Falls back to env vars / defaults if the relayer is unreachable.
 */
export async function fetchBridgeConfig(): Promise<BridgeConfig> {
  try {
    const res = await fetch(`${RELAYER_API_URL}/config`);
    if (res.ok) return await res.json();
  } catch (err) {
    console.warn("Could not fetch config from relayer, using defaults");
  }
  return {
    sourceChain: {
      chainId: 31337,
      rpcUrl: "http://localhost:8545",
      bridgeContractAddress: process.env.NEXT_PUBLIC_SOURCE_BRIDGE_ADDRESS || "",
      tokenContractAddress: process.env.NEXT_PUBLIC_SOURCE_TOKEN_ADDRESS || "",
    },
    destinationChain: {
      chainId: 31337,
      rpcUrl: "http://localhost:8545",
      bridgeContractAddress: process.env.NEXT_PUBLIC_DEST_BRIDGE_ADDRESS || "",
      wrappedTokenContractAddress: process.env.NEXT_PUBLIC_WRAPPED_TOKEN_ADDRESS || "",
    },
  };
}
