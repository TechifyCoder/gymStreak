# forge-api

Backend API for **Forge** — a personal gym-consistency app.

Stack: Node.js 20 · Express · TypeScript · Drizzle ORM · PostgreSQL (Neon) · Google Sign-In

---

## Local development

### 1. Prerequisites

- Node.js 20+
- pnpm (`npm i -g pnpm`)

### 2. Install

```bash
cd forge-api
pnpm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Fill in every variable (see comments in `.env.example`).

**Generate `JWT_SECRET`:**
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Run migrations

```bash
pnpm db:generate   # generate SQL migration files from schema
pnpm db:migrate    # apply migrations to Neon
```

### 5. Start dev server

```bash
pnpm dev           # tsx watch — hot reload
```

### 6. Run tests

```bash
pnpm test          # vitest run (no DB needed — DB is mocked)
```

---

## Neon setup (manual steps)

1. Go to [https://neon.tech](https://neon.tech) → **New project**.
2. Choose a region close to your Render deployment (e.g. `aws-ap-south-1` for India).
3. In **Dashboard → Connection Details**, select **Pooled connection** and copy the string.
   It looks like:
   ```
   postgresql://user:password@ep-xxx-pooler.ap-south-1.aws.neon.tech/dbname?sslmode=require
   ```
4. Paste it as `DATABASE_URL` in your `.env` and in Render's env vars.

---

## Google Cloud setup (manual steps)

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com) → **Create Project** (e.g. `forge-app`).
2. **APIs & Services → OAuth consent screen**
   - User type: **External**
   - App name: Forge, your email
   - Save and continue through all steps (no scopes needed beyond the defaults).
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: **Web application**
   - Name: `Forge Web Client`
   - Authorised JavaScript origins: add `http://localhost:8081` (Expo dev) and your Render URL later.
   - Copy the **Client ID** → paste as `GOOGLE_WEB_CLIENT_ID` in `.env` and Render.
4. For the Expo mobile app you will later create an **Android OAuth client ID** (SHA-1 fingerprint required). The Web client ID above is what the backend verifies.

---

## Deploy to Render

### Build & start commands

| Field           | Value                           |
|-----------------|---------------------------------|
| Build command   | `pnpm install && pnpm build`    |
| Start command   | `node dist/index.js`            |
| Health check    | `/health`                       |
| Node version    | `20`                            |

### Environment variables to set on Render

```
NODE_ENV=production
PORT=3000                     # Render sets this automatically; keep the default
DATABASE_URL=<neon pooled URL>
JWT_SECRET=<generated secret>
JWT_EXPIRES_IN=30d
GOOGLE_WEB_CLIENT_ID=<web client id>
ALLOWED_ORIGINS=https://your-render-url.onrender.com,http://localhost:8081
```

> **Note:** Free Render instances spin down after 15 minutes of inactivity.
> The first request after a cold-start can take 20–30 s. This is fine for personal use.

---

## API reference

### `GET /health`
No auth required.
```json
{ "ok": true, "time": "2026-11-14T05:07:00.000Z" }
```

### `POST /api/v1/auth/google`
Body: `{ "idToken": "<google id token>" }`

Returns:
```json
{
  "token": "<jwt>",
  "user": { "id": "uuid", "email": "...", "name": "...", "avatarUrl": "..." }
}
```

### `GET /api/v1/me`
Header: `Authorization: Bearer <jwt>`

Returns:
```json
{
  "user": { "id": "...", "email": "...", "name": "...", "avatarUrl": "...", "timezone": "Asia/Kolkata" },
  "habits": [
    {
      "id": "...", "slug": "gym", "name": "Gym",
      "offWeekdays": [0],
      "locationLat": null, "locationLng": null, "radiusM": 150
    }
  ]
}
```

---

## npm scripts

| Script         | What it does                                |
|----------------|---------------------------------------------|
| `pnpm dev`     | tsx watch — hot reload                      |
| `pnpm build`   | tsup → `dist/`                              |
| `pnpm start`   | `node dist/index.js` (production)           |
| `pnpm test`    | vitest run (all tests, DB mocked)           |
| `pnpm db:generate` | Generate SQL migrations from schema     |
| `pnpm db:migrate`  | Apply pending migrations to Neon        |
| `pnpm db:studio`   | Open Drizzle Studio (GUI for the DB)    |

---

## Ops notes (Phase 4)

### Cold start — Render free tier

Render free instances sleep after **15 minutes** of inactivity. The first request wakes the dyno and takes **20–30 s**. The mobile app has a 30 s timeout and shows "Server may be starting up — try again." This is acceptable for personal use.

**To eliminate cold starts:** upgrade to Render Starter (\$7/mo), or point an uptime monitor (e.g. [UptimeRobot](https://uptimerobot.com) — free) at `GET /health` every 10 minutes.

### JWT_SECRET rotation

Change `JWT_SECRET` in Render → Environment. All existing sessions are **immediately invalidated** — every user must sign in again. Rotate every 90 days or if the secret leaks.

```bash
# Generate a new secret
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Neon backup

```bash
# Snapshot via pg_dump (save off-server)
pg_dump "$DATABASE_URL" -Fc -f forge-$(date +%Y%m%d).dump

# Restore if needed
pg_restore -d "$DATABASE_URL" forge-20260101.dump
```

Or use Neon Console → **Branches** → "Create branch" for a free, instant point-in-time snapshot.

### Upgrading the APK

```bash
# Reinstall over existing installation (keeps data)
adb install -r path/to/forge-preview.apk

# Bump versionCode in app.json before each new build
# "versionCode": 2   ← increment each release
```

---

## API reference — full (Phase 4)

### `GET /api/v1/habits/gym/summary`
Auth required. Returns streak, week strip, and milestone info.
```json
{
  "currentStreak": 7,
  "bestStreak": 14,
  "totalCheckins": 42,
  "checkedInToday": false,
  "todayIsRestDay": false,
  "nextMilestone": { "target": 14, "daysToGo": 7 },
  "justReachedMilestone": null,
  "hasLocation": true,
  "week": [
    { "date": "2026-11-09", "weekdayLabel": "M", "status": "done" },
    { "date": "2026-11-15", "weekdayLabel": "Su", "status": "rest" }
  ]
}
```

### `POST /api/v1/checkins`
Body: `{ "lat": 22.7, "lng": 75.8, "accuracyM": 12 }`

Success `201`:
```json
{
  "checkin": { "id": "...", "checkinDate": "2026-11-15", "distanceM": 34, "accuracyM": 12, "valid": true },
  "distanceM": 34,
  "currentStreak": 7,
  "justReachedMilestone": 7
}
```

Error codes: `GYM_LOCATION_NOT_SET` · `REST_DAY` · `ALREADY_CHECKED_IN` · `LOW_GPS_ACCURACY` · `TOO_FAR_FROM_GYM`

---

## Known limitations (all phases)

| Limitation | Detail |
|-----------|--------|
| Photos not backed up | Proof photos live only in app's `documentDirectory`. Uninstalling the app loses all photos. Check-in records remain in DB. |
| No offline mode | Check-ins require a live internet connection. |
| Single habit in app UI | DB schema supports multiple habits; the mobile app only shows "gym". Adding more habits requires new screens. |
| No streak recovery | Missed days permanently break the streak. No retroactive check-ins. |
| Render cold start | ~30 s delay after 15 min inactivity on free tier. |
| Android only | No iOS build configured. No Apple developer account required for personal APK sideloading. |
| In-memory rate limit | Rate limiter resets on server restart — fine for a single-user personal app. |

