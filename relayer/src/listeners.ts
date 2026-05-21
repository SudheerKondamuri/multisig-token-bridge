import { ethers } from "ethers";
import { BRIDGE_ABI } from "./abi";
import { createTransaction, updateTransactionStatus } from "./db";
import { generateValidatorSignatures } from "./signer";

let sourceProvider: ethers.WebSocketProvider | ethers.JsonRpcProvider | null = null;
let destProvider: ethers.WebSocketProvider | ethers.JsonRpcProvider | null = null;

/**
 * Create a provider — uses WebSocket if URL starts with ws://, otherwise HTTP.
 */
function createProvider(url: string): ethers.WebSocketProvider | ethers.JsonRpcProvider {
  if (url.startsWith("ws://") || url.startsWith("wss://")) {
    return new ethers.WebSocketProvider(url);
  }
  return new ethers.JsonRpcProvider(url);
}

/**
 * Start listening for bridge events on both chains.
 */
export function startListeners(): void {
  const sourceRpc = process.env.SOURCE_CHAIN_RPC_URL;
  const destRpc = process.env.DESTINATION_CHAIN_RPC_URL;
  const sourceBridgeAddr = process.env.SOURCE_BRIDGE_ADDRESS;
  const destBridgeAddr = process.env.DESTINATION_BRIDGE_ADDRESS;

  if (!sourceRpc || !destRpc) {
    console.warn("[LISTENER] RPC URLs not configured — running in API-only mode");
    return;
  }

  if (!sourceBridgeAddr || !destBridgeAddr) {
    console.warn("[LISTENER] Bridge addresses not configured — running in API-only mode");
    return;
  }

  // ─── Source Chain: Listen for TokensLocked ───
  try {
    sourceProvider = createProvider(sourceRpc);
    const sourceBridge = new ethers.Contract(sourceBridgeAddr, BRIDGE_ABI, sourceProvider);

    sourceBridge.on(
      "TokensLocked",
      async (
        token: string,
        sender: string,
        recipient: string,
        amount: bigint,
        nonce: bigint,
        event: ethers.EventLog
      ) => {
        console.log(`[SOURCE] TokensLocked detected:`);
        console.log(`  Token:     ${token}`);
        console.log(`  Sender:    ${sender}`);
        console.log(`  Recipient: ${recipient}`);
        console.log(`  Amount:    ${amount.toString()}`);
        console.log(`  Nonce:     ${nonce.toString()}`);
        console.log(`  TxHash:    ${event.transactionHash}`);

        const sourceChainId = Number(process.env.SOURCE_CHAIN_ID || "11155111");
        const destChainId = Number(process.env.DESTINATION_CHAIN_ID || "80002");

        try {
          // 1. Store in database with LOCKED status
          await createTransaction({
            sourceTxHash: event.transactionHash,
            sourceChainId,
            destinationChainId: destChainId,
            senderAddress: sender,
            recipientAddress: recipient,
            tokenAddress: token,
            amount: amount.toString(),
            nonce: Number(nonce),
            status: "LOCKED",
          });
          console.log(`[SOURCE] Transaction stored with status LOCKED`);

          // 2. Generate validator signatures
          const wrappedTokenAddr = process.env.WRAPPED_TOKEN_ADDRESS;
          if (!wrappedTokenAddr) {
            console.error("[SOURCE] WRAPPED_TOKEN_ADDRESS not set — cannot mint");
            return;
          }

          await updateTransactionStatus(event.transactionHash, "SIGNING");

          const signatures = await generateValidatorSignatures(
            wrappedTokenAddr,
            recipient,
            amount,
            nonce,
            BigInt(destChainId)
          );

          await updateTransactionStatus(event.transactionHash, "SIGNED");
          console.log(`[SOURCE] Quorum signatures generated`);

          // 3. Submit mint transaction on destination chain
          const destWallet = new ethers.Wallet(
            (process.env.VALIDATOR_PRIVATE_KEYS || "").split(",")[0].trim(),
            destProvider!
          );
          const destBridgeContract = new ethers.Contract(
            destBridgeAddr,
            BRIDGE_ABI,
            destWallet
          );

          console.log(`[RELAYER] Submitting mint transaction on destination chain...`);
          const mintTx = await destBridgeContract.mint(
            signatures,
            wrappedTokenAddr,
            recipient,
            amount,
            nonce
          );
          const receipt = await mintTx.wait();

          await updateTransactionStatus(
            event.transactionHash,
            "MINTED",
            receipt.hash
          );
          console.log(`[RELAYER] Mint successful! Dest TxHash: ${receipt.hash}`);
        } catch (err) {
          console.error(`[SOURCE] Error processing TokensLocked:`, err);
          try {
            await updateTransactionStatus(event.transactionHash, "FAILED");
          } catch (_) {}
        }
      }
    );

    console.log(`[LISTENER] Listening for TokensLocked on source chain (${sourceBridgeAddr})`);
  } catch (err) {
    console.error("[LISTENER] Failed to start source chain listener:", err);
  }

  // ─── Destination Chain: Listen for TokensBurned ───
  try {
    destProvider = createProvider(destRpc);
    const destBridge = new ethers.Contract(destBridgeAddr, BRIDGE_ABI, destProvider);

    destBridge.on(
      "TokensBurned",
      async (
        token: string,
        sender: string,
        recipient: string,
        amount: bigint,
        nonce: bigint,
        event: ethers.EventLog
      ) => {
        console.log(`[DEST] TokensBurned detected:`);
        console.log(`  Token:     ${token}`);
        console.log(`  Sender:    ${sender}`);
        console.log(`  Recipient: ${recipient}`);
        console.log(`  Amount:    ${amount.toString()}`);
        console.log(`  Nonce:     ${nonce.toString()}`);
        console.log(`  TxHash:    ${event.transactionHash}`);

        const sourceChainId = Number(process.env.SOURCE_CHAIN_ID || "11155111");
        const destChainId = Number(process.env.DESTINATION_CHAIN_ID || "80002");

        try {
          // 1. Store burn event
          await createTransaction({
            sourceTxHash: event.transactionHash,
            sourceChainId: destChainId,
            destinationChainId: sourceChainId,
            senderAddress: sender,
            recipientAddress: recipient,
            tokenAddress: token,
            amount: amount.toString(),
            nonce: Number(nonce),
            status: "BURNED",
          });

          // 2. Generate signatures for unlock on source chain
          const sourceTokenAddr = process.env.SOURCE_TOKEN_ADDRESS;
          if (!sourceTokenAddr) {
            console.error("[DEST] SOURCE_TOKEN_ADDRESS not set — cannot unlock");
            return;
          }

          const signatures = await generateValidatorSignatures(
            sourceTokenAddr,
            recipient,
            amount,
            nonce,
            BigInt(sourceChainId)
          );

          await updateTransactionStatus(event.transactionHash, "SIGNED");

          // 3. Submit unlock on source chain
          const sourceWallet = new ethers.Wallet(
            (process.env.VALIDATOR_PRIVATE_KEYS || "").split(",")[0].trim(),
            sourceProvider!
          );
          const sourceBridgeContract = new ethers.Contract(
            sourceBridgeAddr,
            BRIDGE_ABI,
            sourceWallet
          );

          console.log(`[RELAYER] Submitting unlock transaction on source chain...`);
          const unlockTx = await sourceBridgeContract.unlock(
            signatures,
            sourceTokenAddr,
            recipient,
            amount,
            nonce
          );
          const receipt = await unlockTx.wait();

          await updateTransactionStatus(
            event.transactionHash,
            "COMPLETED",
            receipt.hash
          );
          console.log(`[RELAYER] Unlock successful! Source TxHash: ${receipt.hash}`);
        } catch (err) {
          console.error(`[DEST] Error processing TokensBurned:`, err);
          try {
            await updateTransactionStatus(event.transactionHash, "FAILED");
          } catch (_) {}
        }
      }
    );

    console.log(`[LISTENER] Listening for TokensBurned on destination chain (${destBridgeAddr})`);
  } catch (err) {
    console.error("[LISTENER] Failed to start destination chain listener:", err);
  }
}

/**
 * Cleanup providers on shutdown.
 */
export async function stopListeners(): Promise<void> {
  if (sourceProvider && sourceProvider instanceof ethers.WebSocketProvider) {
    await sourceProvider.destroy();
  }
  if (destProvider && destProvider instanceof ethers.WebSocketProvider) {
    await destProvider.destroy();
  }
  console.log("[LISTENER] Providers destroyed");
}
