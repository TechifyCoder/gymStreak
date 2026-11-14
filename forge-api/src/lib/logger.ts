import pino from "pino";
import { env } from "../config/env";

function buildLogger() {
  if (env.NODE_ENV === "test") {
    return pino({ level: "silent" });
  }
  if (env.NODE_ENV === "production") {
    return pino({ level: "info" });
  }
  return pino({
    level: "debug",
    transport: {
      target: "pino-pretty",
      options: { colorize: true, ignore: "pid,hostname" },
    },
  });
}

export const logger = buildLogger();

