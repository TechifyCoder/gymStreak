import { env } from "./config/env";
import app from "./app";
import { closeDb } from "./db/client";
import { logger } from "./lib/logger";

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "⚡ Forge API is running");
});

// ─── Graceful shutdown ────────────────────────────────────────────────────────

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Received shutdown signal — draining connections");

  server.close(async () => {
    try {
      await closeDb();
      logger.info("DB pool closed. Goodbye 👋");
      process.exit(0);
    } catch (err) {
      logger.error({ err }, "Error closing DB pool");
      process.exit(1);
    }
  });
}

process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT",  () => { void shutdown("SIGINT"); });

