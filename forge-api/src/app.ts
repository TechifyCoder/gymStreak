import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { errorHandler } from "./middleware/errorHandler";
import healthRouter from "./routes/health";
import authRouter from "./routes/v1/auth";
import meRouter from "./routes/v1/me";
import habitsRouter from "./routes/v1/habits";
import checkinsRouter from "./routes/v1/checkins";
import studyRouter from "./routes/v1/study";

const app = express();

// ─── Trust proxy (Render, Railway, etc.) ─────────────────────────────────────
app.set("trust proxy", 1);

// ─── Security headers ─────────────────────────────────────────────────────────
app.use(helmet());

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

// ─── Global rate limit: 100 req / 15 min per IP ───────────────────────────────
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests, slow down." } },
  }),
);

// ─── Body parsing (100 kb hard cap) ──────────────────────────────────────────
app.use(express.json({ limit: "100kb" }));

// ─── Request logging (method, path, status, latency) ─────────────────────────
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const ms  = Date.now() - start;
    const lvl = res.statusCode >= 500 ? "error"
              : res.statusCode >= 400 ? "warn"
              : "info";
    logger[lvl](
      { method: req.method, path: req.path, status: res.statusCode, ms },
      `${req.method} ${req.path} ${res.statusCode} (${ms}ms)`,
    );
  });
  next();
});

// ─── Routes ───────────────────────────────────────────────────────────────────

// Health check — public, no DB
app.use(healthRouter);

// Auth — tighter rate limit: 20 req / 15 min per IP
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many auth attempts." } },
});
app.use("/api/v1/auth", authLimiter, authRouter);

// User profile
app.use("/api/v1/me", meRouter);

// Habits (gym location)
app.use("/api/v1/habits", habitsRouter);

// Check-ins
app.use("/api/v1/checkins", checkinsRouter);

// Study mode
app.use("/api/v1/study", studyRouter);

// ─── 404 catch-all ───────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
});

// ─── Central error handler ────────────────────────────────────────────────────
app.use(errorHandler);

export default app;

