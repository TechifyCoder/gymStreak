import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

if (!process.env["DATABASE_URL"]) {
  throw new Error("DATABASE_URL must be set in your .env file before running drizzle-kit commands.");
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env["DATABASE_URL"],
  },
  strict: true,
  verbose: true,
});

