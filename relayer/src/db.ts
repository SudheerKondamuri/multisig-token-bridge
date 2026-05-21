import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

/**
 * Initialize the database schema. Creates the bridge_transactions table
 * if it doesn't exist.
 */
export async function initializeDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS bridge_transactions (
        id SERIAL PRIMARY KEY,
        source_tx_hash VARCHAR(66) UNIQUE NOT NULL,
        destination_tx_hash VARCHAR(66) UNIQUE,
        source_chain_id INT NOT NULL,
        destination_chain_id INT NOT NULL,
        sender_address VARCHAR(42) NOT NULL,
        recipient_address VARCHAR(42) NOT NULL,
        token_address VARCHAR(42) NOT NULL,
        amount NUMERIC(78, 0) NOT NULL,
        nonce BIGINT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'LOCKED',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log("[DB] Schema initialized successfully");
  } finally {
    client.release();
  }
}

/**
 * Insert a new bridge transaction record.
 */
export async function createTransaction(data: {
  sourceTxHash: string;
  sourceChainId: number;
  destinationChainId: number;
  senderAddress: string;
  recipientAddress: string;
  tokenAddress: string;
  amount: string;
  nonce: number;
  status: string;
}): Promise<void> {
  await pool.query(
    `INSERT INTO bridge_transactions 
      (source_tx_hash, source_chain_id, destination_chain_id, sender_address, 
       recipient_address, token_address, amount, nonce, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (source_tx_hash) DO NOTHING`,
    [
      data.sourceTxHash,
      data.sourceChainId,
      data.destinationChainId,
      data.senderAddress,
      data.recipientAddress,
      data.tokenAddress,
      data.amount,
      data.nonce,
      data.status,
    ]
  );
}

/**
 * Update the status of a bridge transaction and optionally set
 * the destination tx hash.
 */
export async function updateTransactionStatus(
  sourceTxHash: string,
  status: string,
  destinationTxHash?: string
): Promise<void> {
  if (destinationTxHash) {
    await pool.query(
      `UPDATE bridge_transactions 
       SET status = $1, destination_tx_hash = $2, updated_at = NOW() 
       WHERE source_tx_hash = $3`,
      [status, destinationTxHash, sourceTxHash]
    );
  } else {
    await pool.query(
      `UPDATE bridge_transactions 
       SET status = $1, updated_at = NOW() 
       WHERE source_tx_hash = $2`,
      [status, sourceTxHash]
    );
  }
}

/**
 * Get all transactions for a given user address (as sender or recipient).
 */
export async function getTransactionsByUser(userAddress: string) {
  const result = await pool.query(
    `SELECT source_tx_hash, destination_tx_hash, sender_address, 
            recipient_address, amount, status, token_address,
            source_chain_id, destination_chain_id, nonce, created_at
     FROM bridge_transactions 
     WHERE LOWER(sender_address) = LOWER($1) 
        OR LOWER(recipient_address) = LOWER($1)
     ORDER BY created_at DESC`,
    [userAddress]
  );
  return result.rows;
}

/**
 * Get a transaction by its source tx hash.
 */
export async function getTransactionByHash(sourceTxHash: string) {
  const result = await pool.query(
    `SELECT * FROM bridge_transactions WHERE source_tx_hash = $1`,
    [sourceTxHash]
  );
  return result.rows[0] || null;
}

export { pool };
