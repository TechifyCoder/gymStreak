<div align="center">
  <img src="./forge-app/assets/icon.png" width="96" height="96" alt="Forge Logo" />
  <h1>Forge</h1>
  <p><strong>Personal Gym &amp; Study Consistency Tracker for Android</strong></p>
  <p>
    <code>forge-app v1.16.0 (versionCode 17)</code> &middot;
    <code>forge-api v1.8.0</code> &middot;
    Timezone: <code>Asia/Kolkata</code>
  </p>
</div>

---

## About

**Forge** is a privacy-first habit consistency app built for personal daily discipline across **Gym** and **Study**. Every business rule—distance checks, minimum workout duration, streak math, grace days, and milestone badges—is verified on the server in `Asia/Kolkata` time, never trusting the phone's clock. Proof photos and study frames **never leave the phone**.

---

## Features

### Gym Mode
- **Live Camera Check-In**: In-app camera capture only (no gallery uploads). Only the latest check-in photo is kept locally on-device (`last-checkin.jpg`) with a tap-to-enlarge viewer.
- **GPS &amp; Anti-Cheat Verification**:
  - Save your gym location with a configurable radius (`50–500 m`, default `150 m`).
  - Checks reject mock locations (`MOCK_LOCATION`), low GPS accuracy (`> 100 m`), stale fixes (`> 60 s`), and fixes outside the radius (`NOT_IN_RADIUS`).
  - **Two-step check-in**: Start workout → wait minimum stay (`MIN_STAY_MINUTES`, default `20 min`, countdown synced from server) → Complete workout at the gym. Workouts started before midnight can be completed until `03:00 IST`.
- **Offline Fallback**: If the network is unreachable during Start/Complete, check-ins run locally against the cached gym location, queue in AsyncStorage, and auto-sync within `24 hours` once online (flagging clock drift `> 120 s` without losing valid data).
- **Sunday Rest Day**: Sunday is neutral—never breaks your streak and requires no check-in.

### Study Mode
- **Distraction-Free Recording**: Covers the camera with a black screen while showing a dim timer, frame count, and battery percentage. Captures periodic frames (every `60 s`, legacy `30 s` supported) plus a final frame on End—no gallery uploads.
- **Flexible Daily Goals**: Per-user goal between `30 min` and `5 h` (`15 min` steps, default `2 h`). Goal changes take effect starting **tomorrow (IST)** so past streaks never shift.
- **Planned Sessions &amp; Practice Timer**: Pick a session length (`25 min`, `45 min`, `1 h`, `2 h`, or unlimited) with vibration alert on completion, or run a non-counted practice timer.
- **Offline Queue, Playback &amp; Cleanup**: Sessions sync idempotently when internet returns. Replay sessions as a frame slideshow (`1x / 2x / 4x`, pause, scrub) and delete frames manually—old synced/rejected frame folders are automatically cleaned up after 14 days.

### Streaks, Free Passes &amp; Badges
- **3 Free Passes (Grace Days) per Month**: A missed scheduled day while a streak is active is automatically forgiven up to 3 times per calendar month (IST) without breaking or incrementing the streak.
- **13 Milestone Badges**: `[3, 7, 14, 21, 30, 45, 60, 75, 90, 120, 180, 270, 365]` days across 5 tiers (`bronze`, `silver`, `sapphire`, `violet`, `legend`), with distinct Gym and Study names, colors, celebration modal, and shareable streak card (no personal data included).

### History Calendar &amp; Visual Stats
- **Shared Calendar History**: Switch between `Gym | Study` with circular day cells, non-color cues (check, shield, X, dash), swipeable month navigation, offline caching, and tap-to-inspect day details.
- **Graph-First Stats Screen**:
  - **Gym**: 30-day attendance card, this week vs last week circle rows, 30-day circle grid, 6-month horizontal bars, time-of-day buckets, and best weekday bars.
  - **Study**: Weekly totals, 14-day vertical bars with a dashed daily goal line, and short plain-language insights.

### Reminders, Widgets &amp; Daily Quote
- **Smart Local Notifications**: One daily reminder using real streak/badge/grace data (skipped on rest days or after completion), a workout-complete alert at `canCompleteAt`, and a weekly summary notification (`expo-notifications`).
- **Android Home Screen Widgets**: `ForgeSmall` (`2x2`) and `ForgeWide` (`4x2`) via `react-native-android-widget`, synced from the latest summary snapshot with stale-day handling.
- **Daily Quote Card**: Local offline quote deck (`forge-app/src/data/quotes.json`) rotated daily on Home.

---

## Tech Stack

| Layer | Technologies |
|-------|--------------|
| **Mobile (`forge-app`)** | Expo SDK 52, React Native 0.76, TypeScript, `expo-router`, TanStack Query v5 (persisted to AsyncStorage), `expo-camera`, `expo-location`, `expo-notifications`, `expo-battery`, `expo-keep-awake`, `react-native-svg`, `react-native-android-widget`, `react-native-view-shot`, `expo-sharing`, `@react-native-google-signin/google-signin` |
| **Backend (`forge-api`)** | Node.js 20+, Express 4, TypeScript, Drizzle ORM + `drizzle-kit`, PostgreSQL (Neon), Zod, `google-auth-library`, JWT, Helmet, `express-rate-limit`, Pino |
| **Build &amp; Hosting** | EAS Build (Android APK sideloading), Render (backend API), Neon (serverless Postgres) |

### Design Theme
Obsidian dark aesthetic using centralized tokens in [`forge-app/src/theme/index.ts`](./forge-app/src/theme/index.ts):
- Background `#0A0A0B` &middot; Surface `#131316` &middot; Raised `#1A1A1D`
- Accent (Ember) `#FF7A1A` &middot; Done / Best `#3DDC97` &middot; Free Pass `#FFB020` &middot; Missed `#D96B6B` &middot; Rest `#7C8CFF`
- Typography: `Sora` (headings &amp; numerals) + `Inter` (body)

---

## Project Structure

```text
gymStreak/
├── README.md                  # This overview
├── forge-api/                 # Backend REST API (Node.js + Express + Drizzle + Neon)
│   ├── src/
│   │   ├── config/            # env, streak, checkin, and study constants
│   │   ├── db/                # Drizzle schema, Neon pool, retry helper, migrations
│   │   ├── lib/               # IST dates, haversine, streak engine, validators, JWT, logger
│   │   ├── middleware/        # Auth & central error handler
│   │   ├── routes/            # /health, /health/db, and /api/v1/* routes
│   │   ├── services/          # auth, checkin, badges, and study services
│   │   └── stats/             # Pure stats computation
│   ├── tests/                 # Vitest test suite
│   ├── .env.example
│   └── README.md              # Backend deployment, Neon & Google Cloud setup guide
└── forge-app/                 # Mobile app (Expo + React Native + expo-router)
    ├── app/
    │   ├── (auth)/login.tsx   # Google Sign-In screen with custom ForgeLogo
    │   └── (app)/             # Home, checkin, set-gym-location, study-session,
    │                          # practice-timer, history, stats, badges, milestone, profile
    ├── assets/                # Custom forged "F" icon, adaptive-icon & splash PNGs
    ├── src/
    │   ├── api/               # Fetch client with timeout/retry + cold-start warmup
    │   ├── badges/            # 13-milestone catalog & medal components
    │   ├── checkin/           # Offline queue & sync engine
    │   ├── components/        # ForgeLogo, StreakRing, shared UI
    │   ├── copy/              # Plain-language insights & quote selector
    │   ├── data/quotes.json   # Local daily quotes
    │   ├── reminders/         # Notification planner & content builders
    │   ├── study/             # Recorder, sync queue, summary & playback helpers
    │   ├── theme/             # Design tokens
    │   └── widget/            # Android home screen widget & snapshot sync
    ├── eas.json
    ├── .env.example
    └── README.md              # Feature-by-feature manual test checklists
```

---

## API Overview

Base prefix: `/api/v1` (all routes except health and Google sign-in require `Authorization: Bearer <jwt>`).

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/health` | Instant liveness check (no DB) |
| `GET` | `/health/db` | Database wake-up &amp; latency check (`select 1`) |
| `POST` | `/api/v1/auth/google` | Verify Google ID token and issue Forge JWT |
| `GET` | `/api/v1/me` | Current user profile &amp; habits |
| `GET` | `/api/v1/habits/gym` | Gym habit configuration &amp; saved coordinates |
| `PUT` | `/api/v1/habits/gym/location` | Save gym coordinates &amp; radius (`50–500 m`) |
| `GET` | `/api/v1/habits/gym/summary` | Streak, grace days, week strip, active check-in &amp; rules |
| `POST` | `/api/v1/checkins` | Start gym check-in (legacy &amp; anti-cheat payloads) |
| `POST` | `/api/v1/habits/gym/checkin/complete` | Complete active gym workout after minimum stay |
| `POST` | `/api/v1/habits/gym/checkin/offline` | Idempotently sync an offline-completed gym check-in |
| `GET` | `/api/v1/checkins?from=&amp;to=` | Completed gym check-ins in date range (`≤ 400 days`) |
| `GET` | `/api/v1/habits/gym/history?month=YYYY-MM` | Monthly gym calendar statuses &amp; stats |
| `GET` | `/api/v1/habits/gym/stats` | Gym chart data (`last30`, `weeks`, `monthly`, `timeBuckets`, `weekdayCounts`) |
| `GET` | `/api/v1/habits/gym/badges` | All gym milestones with earned status &amp; dates |
| `PUT` | `/api/v1/study/goal` | Set Study daily goal (effective tomorrow IST) |
| `GET` | `/api/v1/study/summary` | Study goal progress, streak, grace &amp; week status |
| `POST` | `/api/v1/study/sessions` | Idempotently save a verified Study session |
| `GET` | `/api/v1/study/sessions?limit=30` | Recent Study sessions |
| `GET` | `/api/v1/study/history?month=YYYY-MM` | Monthly Study calendar statuses &amp; stats |

---

## Quick Start

### 1. Backend (`forge-api`)

```powershell
cd forge-api
pnpm install
Copy-Item .env.example .env    # Fill in DATABASE_URL, JWT_SECRET, GOOGLE_WEB_CLIENT_ID
pnpm db:migrate                # Apply pending Drizzle migrations to Neon
pnpm test                      # Run Vitest unit & route tests (DB mocked)
pnpm build                     # Bundle to dist/
pnpm dev                       # Start local server with hot reload
```

See [`forge-api/README.md`](./forge-api/README.md) for Neon setup, Google Cloud OAuth setup, and Render deployment details.

### 2. Mobile App (`forge-app`)

```powershell
cd forge-app
Copy-Item .env.example .env    # Fill in EXPO_PUBLIC_API_URL & EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
npx tsc --noEmit               # Type-check
npx expo start --dev-client -c # Run Metro for dev client
```

### 3. Build &amp; Install Android APK

```powershell
cd forge-app
eas build --profile preview --platform android
adb install -r path\to\forge.apk
```

> **Note:** Launcher icon, adaptive icon, and splash screen updates require a fresh native APK build.

See [`forge-app/README.md`](./forge-app/README.md) for the complete manual test checklists (reminders, history, stats, anti-cheat, widgets, study mode, offline sync).

---

## Environment Variables

**`forge-api/.env`** (see [`forge-api/.env.example`](./forge-api/.env.example)):
- `PORT`, `NODE_ENV`
- `DATABASE_URL` (Neon pooled URL with `?sslmode=verify-full`)
- `JWT_SECRET` (minimum 32 random chars), `JWT_EXPIRES_IN`
- `GOOGLE_WEB_CLIENT_ID`
- `ALLOWED_ORIGINS`
- Optional: `MIN_STAY_MINUTES` (defaults to `20`)

**`forge-app/.env`** (see [`forge-app/.env.example`](./forge-app/.env.example)):
- `EXPO_PUBLIC_API_URL` (backend base URL, no trailing slash)
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (Web client ID, not the Android one)

---

## Privacy &amp; Limitations

- **Photos stay local**: Gym proof photos and Study timelapse frames are stored only in app storage and are never uploaded. Uninstalling the app deletes local media, while streak and session metadata remain in Postgres.
- **Cold starts**: On Render free tier + Neon scale-to-zero, the first request after idle can take 30–60 seconds. The app fires a background `GET /health/db` warm-up on launch, uses extended timeouts/retries, and caches data via TanStack Query persistence.
- **Android only**: Built for personal Android APK sideloading (no Play Store or iOS config yet).
- **Secrets &amp; signing**: Never commit `.env` files or `.jks` keystores to git.
