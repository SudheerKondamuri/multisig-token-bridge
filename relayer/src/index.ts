import express from "express";
import cors from "cors";
import { initializeDatabase, pool } from "./db";
import { startListeners, stopListeners } from "./listeners";
import apiRouter from "./api";

const PORT = parseInt(process.env.RELAYER_API_PORT || "3001", 10);

async function main() {
  console.log("═══════════════════════════════════════════════");
  console.log("  Cross-Chain Bridge Relayer Service");
  console.log("═══════════════════════════════════════════════");

  // 1. Initialize database
  console.log("\n[STARTUP] Initializing database...");
  await initializeDatabase();

  // 2. Start Express API server
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use("/", apiRouter);

  const server = app.listen(PORT, () => {
    console.log(`[STARTUP] API server listening on port ${PORT}`);
  });

  // 3. Start blockchain event listeners
  console.log("[STARTUP] Starting blockchain event listeners...");
  startListeners();

  console.log("[STARTUP] Relayer service is fully operational\n");

  // ─── Graceful Shutdown ───
  const shutdown = async () => {
    console.log("\n[SHUTDOWN] Received shutdown signal...");
    await stopListeners();
    server.close();
    await pool.end();
    console.log("[SHUTDOWN] Relayer shut down cleanly");
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error("[FATAL] Relayer failed to start:", err);
  process.exit(1);
});
