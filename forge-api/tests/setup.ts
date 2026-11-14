/**
 * Sets all required environment variables BEFORE any source module loads.
 * vitest runs this file first (setupFiles in vitest.config.ts).
 */

process.env["PORT"]                 = "3001";
process.env["NODE_ENV"]             = "test";
process.env["DATABASE_URL"]         = "postgresql://test:test@localhost:5432/forge_test";
process.env["JWT_SECRET"]           = "test-secret-that-is-at-least-32-characters-long!";
process.env["JWT_EXPIRES_IN"]       = "30d";
process.env["GOOGLE_WEB_CLIENT_ID"] = "test-google-client-id.apps.googleusercontent.com";
process.env["ALLOWED_ORIGINS"]      = "http://localhost:8081";

