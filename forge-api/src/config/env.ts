import * as dotenv from "dotenv";
import { z } from "zod";

// Load .env before anything else reads process.env
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid URL"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("30d"),
  GOOGLE_WEB_CLIENT_ID: z.string().min(1, "GOOGLE_WEB_CLIENT_ID is required"),
  ALLOWED_ORIGINS: z.string().default("http://localhost:8081"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Use console.error here — logger hasn't loaded yet
  console.error("[startup] Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

