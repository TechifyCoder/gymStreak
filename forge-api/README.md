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

## Known limitations (Phase 1)

- No check-in endpoint yet (Phase 2).
- No streak calculation yet (Phase 2).
- Google token audience is validated against `GOOGLE_WEB_CLIENT_ID` only; the Android client ID will be added in Phase 2.
- Rate limits are in-memory and reset on restart — fine for a single instance.

