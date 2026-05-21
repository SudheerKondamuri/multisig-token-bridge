import { Router, Request, Response } from "express";
import { getTransactionsByUser, getTransactionByHash } from "./db";

const router = Router();

/**
 * GET /health
 * Health check endpoint for Docker healthcheck.
 */
router.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    service: "bridge-relayer",
  });
});

/**
 * GET /config
 * Returns deployed contract addresses and chain configuration.
 * The frontend fetches this on load to know which contracts to interact with.
 */
router.get("/config", (_req: Request, res: Response) => {
  res.status(200).json({
    sourceChain: {
      chainId: Number(process.env.SOURCE_CHAIN_ID || "31337"),
      rpcUrl: "http://localhost:8545",
      bridgeContractAddress: process.env.SOURCE_BRIDGE_ADDRESS || "",
      tokenContractAddress: process.env.SOURCE_TOKEN_ADDRESS || "",
    },
    destinationChain: {
      chainId: Number(process.env.DESTINATION_CHAIN_ID || "31337"),
      rpcUrl: "http://localhost:8545",
      bridgeContractAddress: process.env.DESTINATION_BRIDGE_ADDRESS || "",
      wrappedTokenContractAddress: process.env.WRAPPED_TOKEN_ADDRESS || "",
    },
  });
});

/**
 * GET /transactions/:userAddress
 * Returns all bridge transactions for a given user address.
 */
router.get("/transactions/:userAddress", async (req: Request, res: Response) => {
  try {
    const { userAddress } = req.params;

    if (!userAddress || !/^0x[a-fA-F0-9]{40}$/.test(userAddress)) {
      res.status(400).json({ error: "Invalid Ethereum address" });
      return;
    }

    const rows = await getTransactionsByUser(userAddress);

    const transactions = rows.map((row: any) => ({
      sourceTxHash: row.source_tx_hash,
      destinationTxHash: row.destination_tx_hash || null,
      sender: row.sender_address,
      recipient: row.recipient_address,
      amount: row.amount.toString(),
      status: row.status,
      timestamp: row.created_at
        ? new Date(row.created_at).toISOString()
        : new Date().toISOString(),
    }));

    res.status(200).json({ transactions });
  } catch (err) {
    console.error("[API] Error fetching transactions:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /transaction/:txHash
 * Returns details for a single bridge transaction by source tx hash.
 */
router.get("/transaction/:txHash", async (req: Request, res: Response) => {
  try {
    const { txHash } = req.params;
    const row = await getTransactionByHash(txHash);

    if (!row) {
      res.status(404).json({ error: "Transaction not found" });
      return;
    }

    res.status(200).json({
      sourceTxHash: row.source_tx_hash,
      destinationTxHash: row.destination_tx_hash || null,
      sender: row.sender_address,
      recipient: row.recipient_address,
      amount: row.amount.toString(),
      status: row.status,
      timestamp: row.created_at
        ? new Date(row.created_at).toISOString()
        : new Date().toISOString(),
    });
  } catch (err) {
    console.error("[API] Error fetching transaction:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
