import { ethers } from "ethers";

/**
 * Generate a quorum of validator signatures for a bridge message.
 * Simulates a 3-of-5 validator network using multiple private keys.
 */
export async function generateValidatorSignatures(
  token: string,
  recipient: string,
  amount: bigint,
  nonce: bigint,
  chainId: bigint,
  quorumCount: number = 3
): Promise<string[]> {
  const validatorKeys = (process.env.VALIDATOR_PRIVATE_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  if (validatorKeys.length < quorumCount) {
    throw new Error(
      `Not enough validator keys. Need ${quorumCount}, have ${validatorKeys.length}`
    );
  }

  // Construct the message hash exactly as the contract does:
  // keccak256(abi.encodePacked(token, recipient, amount, nonce, chainId))
  const messageHash = ethers.solidityPackedKeccak256(
    ["address", "address", "uint256", "uint256", "uint256"],
    [token, recipient, amount, nonce, chainId]
  );
  const messageBytes = ethers.getBytes(messageHash);

  const signatures: string[] = [];
  for (let i = 0; i < quorumCount; i++) {
    const wallet = new ethers.Wallet(validatorKeys[i]);
    const signature = await wallet.signMessage(messageBytes);
    signatures.push(signature);
    console.log(`[SIGNER] Validator ${i + 1} (${wallet.address}) signed message`);
  }

  return signatures;
}

/**
 * Get all validator addresses from the configured private keys.
 */
export function getValidatorAddresses(): string[] {
  const validatorKeys = (process.env.VALIDATOR_PRIVATE_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  return validatorKeys.map((key) => new ethers.Wallet(key).address);
}
