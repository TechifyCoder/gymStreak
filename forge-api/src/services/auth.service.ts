import { OAuth2Client } from "google-auth-library";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { withDbRetry } from "../db/retry";
import { users, habits } from "../db/schema";
import type { User } from "../db/schema";
import { env } from "../config/env";
import { AppError } from "../middleware/errorHandler";
import { logger } from "../lib/logger";

const oauthClient = new OAuth2Client(env.GOOGLE_WEB_CLIENT_ID);

// ─── Types ────────────────────────────────────────────────────────────────────

interface GoogleProfile {
  sub: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

// ─── Verify Google ID token ───────────────────────────────────────────────────
// ANY failure from google-auth-library becomes 401 INVALID_TOKEN.
// We log at warn level so Render logs show the rejection reason without
// leaking the raw idToken value.

export async function verifyGoogleToken(idToken: string): Promise<GoogleProfile> {
  let ticket;
  try {
    ticket = await oauthClient.verifyIdToken({
      idToken,
      audience: env.GOOGLE_WEB_CLIENT_ID,
    });
  } catch (err) {
    // Log the library-level reason (e.g. "Token used too late", "Invalid signature")
    // but never log the token itself.
    logger.warn(
      { reason: err instanceof Error ? err.message : String(err) },
      "Google token verification failed",
    );
    throw new AppError(401, "INVALID_TOKEN", "Google ID token is invalid or expired");
  }

  const payload = ticket.getPayload();

  if (!payload) {
    logger.warn("Google verifyIdToken returned a ticket with no payload");
    throw new AppError(401, "INVALID_TOKEN", "Google token carried no payload");
  }

  if (!payload["email"] || !payload["email_verified"]) {
    throw new AppError(401, "INVALID_TOKEN", "Google account email is missing or not verified");
  }

  return {
    sub:       payload["sub"],
    email:     payload["email"],
    name:      payload["name"] ?? null,
    avatarUrl: payload["picture"] ?? null,
  };
}

// ─── Upsert user + create default habit for new users ────────────────────────

export async function upsertUser(profile: GoogleProfile): Promise<User> {
  // Upsert: insert or update on google_sub conflict
  const result = await db
    .insert(users)
    .values({
      googleSub: profile.sub,
      email:     profile.email,
      name:      profile.name,
      avatarUrl: profile.avatarUrl,
    })
    .onConflictDoUpdate({
      target: users.googleSub,
      set: {
        email:     profile.email,
        name:      profile.name,
        avatarUrl: profile.avatarUrl,
      },
    })
    .returning();

  const user = result[0];
  if (!user) {
    throw new AppError(500, "DB_ERROR", "Failed to upsert user");
  }

  // Create default gym habit only if the user has no habits yet
  const existing = await withDbRetry(() =>
    db
      .select({ id: habits.id })
      .from(habits)
      .where(eq(habits.userId, user.id)),
  );

  if (existing.length === 0) {
    await db.insert(habits).values({
      userId:      user.id,
      slug:        "gym",
      name:        "Gym",
      offWeekdays: [0],
      radiusM:     150,
    });
  }

  return user;
}

