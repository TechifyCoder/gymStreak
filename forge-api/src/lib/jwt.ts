import jwt from "jsonwebtoken";
import { env } from "../config/env";

export interface ForgeJwtPayload {
  sub: string; // user UUID
}

export function signJwt(payload: ForgeJwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as string,
  });
}

export function verifyJwt(token: string): ForgeJwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded === "string" || typeof decoded["sub"] !== "string") {
    throw new Error("Invalid JWT payload");
  }
  return { sub: decoded["sub"] };
}

