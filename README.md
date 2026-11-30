<div align="center">

# 🌾 Irbid Silos · Temperature Monitoring

**Live grain-temperature monitoring for the 150 silos of the Irbid site, Jordan.**
<br/>
صوامع إربد · نظام مراقبة الحرارة

[![Live demo](https://img.shields.io/badge/Live%20demo-basharagb.github.io%2FIrbid--Silos-2dd4bf?style=for-the-badge&logo=github)](https://basharagb.github.io/Irbid-Silos/)

![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646cff?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3-38bdf8?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white)
![MariaDB](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-003545?logo=mariadb&logoColor=white)
![Responsive](https://img.shields.io/badge/Mobile%20%C2%B7%20Tablet%20%C2%B7%20Desktop-ready-d6b060)

<img src="docs/screenshots/desktop-live.jpg" alt="Live readings on desktop" width="100%"/>

</div>

---

## Contents

- [Live demo](#-live-demo)
- [What it does](#-what-it-does)
- [Screenshots](#-screenshots)
- [How it works](#-how-it-works)
- [Project structure](#-project-structure)
- [Getting started](#-getting-started)
- [Configuration](#-configuration)
- [Scripts](#-scripts)
- [API endpoints](#-api-endpoints)
- [Reading logic](#-reading-logic)
- [Public demo (GitHub Pages)](#-public-demo-github-pages)
- [Security notes](#-security-notes)
- [Credits](#-credits)

---

## 🔗 Live demo

**👉 <https://basharagb.github.io/Irbid-Silos/>**

The demo opens straight on the live view: no password and no server needed. It runs the real
front end on a **snapshot of real readings** taken from the Irbid silos database: 148 silos, 82 active
alerts and 48 hours of history. A yellow **DEMO** banner shows the date of the newest reading. The demo is read-only, so it
doesn't send SMS or change passwords.

On site, the same app talks to the live API, and every value comes straight from the database.

---

## ✨ What it does

| | Feature | Details |
|---|---|---|
| 🗺️ | **Silo map** | All 150 silos (round + interstice) in their real layout, Block A (1–55) and Block B (101–195), colored by status: normal, warning, critical, disconnected, awaiting reading. |
| 🔄 | **Automatic run** | Starts by itself after sign-in and reads every silo in order (24 s per silo, or **2 s on the Fast live reading page**), then retries disconnected silos (up to 6 cycles). Pause or resume at any time. A paused run continues at the same silo, even after a page reload. |
| 👆 | **Manual reading** | Tap any silo to get its latest reading from the API immediately. |
| 🔍 | **Silo inspector** | Sensors S1–S8 with temperature bars, max / average, grain fill level and when each value was measured. |
| 🚨 | **Alerts** | Critical / warning / disconnected alerts, refreshed every 30 s, with filters, search, sound, desktop notifications and SMS to the receivers you configure. |
| 📈 | **Reports** | Temperature graphs (up to 10 silos), single-silo report and alarm report over any period, with CSV export and print. |
| 🔧 | **Maintenance** | Every cable's sensors per silo (white values on solid status boxes), the silo average from its own API endpoint, manual cable test, SMS test. |
| ⏰ | **Schedules** | Daily windows that start and stop automatic runs. |
| 🎨 | **Look & feel** | Light (default) and dark themes (your choice is remembered), accent colors, font size, compact mode and reduced motion. Large, high-contrast silos with clear outlines, easy to read at a glance. |
| 📱 | **Responsive** | Phone: bottom tab bar, the whole map at a glance (with a Zoom button for a swipeable close-up that follows the silo being read), compact counters, bottom-sheet dialogs. Tablet: the full map and touch-friendly controls. Desktop: sidebar layout. Can be installed to the home screen. |
| 🧹 | **No stale data** | Readings are kept in memory only, and every request bypasses the browser cache. *Clear all caches* resets every silo to "awaiting reading" (wheat colour). |

### Status colors

| Status | Rule (same as the API) |
|---|---|
| 🟢 Normal | max temperature < 35 °C |
| 🟡 Warning | 35 °C ≤ max < 40 °C |
| 🔴 Critical | max ≥ 40 °C |
| ⚫ Disconnected | no reading / sensor error |
| 🟤 Awaiting reading | not read yet in this session (wheat) |

---

## 📸 Screenshots

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/phone-live.jpg" alt="Phone · live readings"/></td>
    <td width="33%"><img src="docs/screenshots/phone-alerts.jpg" alt="Phone · alerts"/></td>
    <td width="33%"><img src="docs/screenshots/phone-settings.jpg" alt="Phone · settings"/></td>
  </tr>
  <tr>
    <td align="center">📱 Live readings</td>
    <td align="center">📱 Alerts</td>
    <td align="center">📱 Settings</td>
  </tr>
</table>

<table>
  <tr>
    <td width="40%"><img src="docs/screenshots/tablet-live.jpg" alt="Tablet · live readings"/></td>
    <td width="60%"><img src="docs/screenshots/desktop-alerts.jpg" alt="Desktop · alerts"/><br/><br/><img src="docs/screenshots/desktop-live-dark.jpg" alt="Desktop · dark theme"/></td>
  </tr>
  <tr>
    <td align="center">Tablet</td>
    <td align="center">Desktop: alerts and dark theme</td>
  </tr>
</table>

---

## 🧭 How it works

```mermaid
flowchart LR
    P[Poller / sensors<br/>cables S1–S8] -->|writes readings| DB[(MySQL / MariaDB<br/>silos_irbid_*)]
    DB --> API[Node.js API<br/>Express · port 3000]
    API -->|/api proxy| WEB[React app<br/>Vite · port 5180]
    API -->|alert monitor| DB
    API -->|critical alerts| SMS[GSM gateway<br/>SMS]
    WEB -->|browser| U[Operators<br/>phone · tablet · desktop]
```

- The **browser only talks to its own origin**. Vite proxies `/api/*` to the backend, so there's no CORS.
- **Every value comes from the API.** No reading is saved in the browser. Only preferences, schedules,
  the login and the position of a paused run are kept in `localStorage`.
- The backend's **alert monitor** writes the `alerts` table from the latest readings and texts the SMS
  receivers when a new critical alert appears.

---

## 📁 Project structure

```
Irbid-Silos/
├── front_end/                     React + TypeScript app (Vite, Tailwind, Framer Motion, Recharts)
│   ├── src/
│   │   ├── pages/                 Live readings, Alerts, Reports, Maintenance, Settings, Login
│   │   ├── components/            layout (shell, tab bar), silo (map, inspector), ui primitives
│   │   ├── store/                 scan engine, silos, schedules, prefs, polled feeds
│   │   ├── services/              API clients (readings, alerts, history, cables, auth, sms)
│   │   ├── lib/                   http (no-cache fetch), cache clearing, compensation, status
│   │   ├── config/                API endpoints, timings, silo layout
│   │   └── demo/                  demo-only API (bundled only when VITE_DEMO=true)
│   ├── demo-data/snapshot.json    real data snapshot used by the public demo
│   └── public/                    favicon, logos, web manifest
├── backend/
│   └── replica-backend-node-js/   Node.js API (Express, clean architecture)
│       ├── app.js                 routes: /readings, /alerts, /sms, /env_temp, /login, /health…
│       ├── src/                   application services · infrastructure (db, repos) · presentation
│       ├── scripts/               setup-db.js (tables + accounts), user.js (passwords), benchmark
│       ├── postman_collections/   API smoke tests (run by ./run_all.sh test)
│       └── tests/                 unit tests (node --test)
├── scripts/
│   ├── dev.mjs                    starts API + app together
│   └── make-demo-snapshot.mjs     builds the demo data from the running API (read-only)
├── docs/screenshots/              images used in this README
├── .github/workflows/             GitHub Pages deployment of the demo
├── run_all.sh                     check DB → install → setup → test → start
└── package.json                   root scripts
```

---

## 🚀 Getting started

### Requirements

- **Node.js 20+** and npm
- **MySQL or MariaDB** (XAMPP works) with the Irbid silos database: the poller's tables
  (`silos`, `cables`, `sensors`, `readings`…)

### 1. Install

```bash
git clone https://github.com/basharagb/Irbid-Silos.git
cd Irbid-Silos
npm run install:all
```

### 2. Configure the API

```bash
cp backend/replica-backend-node-js/.env.example backend/replica-backend-node-js/.env
# then set DB_HOST / DB_USER / DB_PASS / DB_NAME, JWT_SECRET, and optionally SEED_PASSWORD
```

### 3. Prepare the database (safe to run again)

```bash
npm run setup
```

This adds only the tables the API needs (`users`, `alerts`, `env_readings`, SMS receivers) and never
touches readings. If the users table is empty, it creates the accounts `ahmed` (admin), `hussein`
(technician) and `bashar` (operator), with passwords taken from `SEED_PASSWORD…` or randomly generated and printed once.
To change a password:

```bash
cd backend && npm run user -- <username> '<new-password>'
```

### 4. Run

```bash
./run_all.sh          # checks DB, installs, sets up, runs all tests, then starts API + app
# or
npm run dev           # API on http://localhost:3000, app on http://localhost:5180
```

Open **<http://localhost:5180>** and sign in.

---

## ⚙️ Configuration

### Backend: `backend/replica-backend-node-js/.env`

| Key | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `3000` / `0.0.0.0` | API address (5000 is taken by macOS AirPlay) |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASS` `DB_NAME` | `localhost` `3306` `root` *(empty)* | database connection |
| `DB_TIMEZONE` | `+00:00` | the poller writes UTC timestamps |
| `WARN_TEMP` / `CRITICAL_TEMP` | `35` / `40` | status thresholds (°C) |
| `ALERT_MONITOR` / `ALERT_MONITOR_INTERVAL_MS` | `true` / `60000` | write the alerts table from the latest readings |
| `SMS_GATEWAY_URL` / `SMS_ALERTS` | *(empty)* / `true` | GSM gateway for SMS; empty → `/sms` answers 503 |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | — / `24h` | login tokens: **set your own long random secret** |
| `SEED_PASSWORD`, `SEED_PASSWORD_<USER>` | *(empty)* | passwords for the default accounts created by `npm run setup` |
| `TEST_USERNAME` / `TEST_PASSWORD` | *(empty)* | account used by the Postman checks in `./run_all.sh test` |

### Frontend: `front_end/.env.local` (optional)

| Key | Meaning |
|---|---|
| `VITE_API_TARGET` | where `/api` is proxied (default `http://localhost:3000`) |
| `VITE_PORT` | dev server port (default `5180`) |
| `VITE_SYNC_SERIAL_URL` / `VITE_SYNC_MAIN_URL` | optional push of readings to the main (ERP) system; off when empty |

---

## 📜 Scripts

| Command | Where | What |
|---|---|---|
| `./run_all.sh` | root | everything: DB check → install → setup → tests → Postman → start |
| `./run_all.sh test` | root | only the checks and tests |
| `./run_all.sh start` | root | just start API + app |
| `npm run dev` | root | API + app together |
| `npm run setup` | root | prepare the database |
| `npm test` | root | backend + frontend unit tests |
| `npm run build` | root | production build of the app (`front_end/dist`) |
| `npm run dev:demo` | `front_end` | run the demo locally (no backend needed) |
| `npm run build:demo` | `front_end` | build the GitHub Pages demo |
| `node scripts/make-demo-snapshot.mjs` | root | refresh the demo data from the running API |

---

## 🔌 API endpoints

| Method | Path | Returns |
|---|---|---|
| `GET` | `/readings/avg/latest/by-silo-number?silo_number=1&silo_number=2…` | latest reading per silo, averaged over its cables (S1–S8 + colors) |
| `GET` | `/readings/latest/by-silo-number?silo_number=…` | latest reading with every cable's sensors |
| `GET` | `/readings/avg/by-silo-number?silo_number=…&start=…&end=…` | history (reports) |
| `GET` | `/silos/level-estimate/by-number?silo_number=…` | estimated grain fill level |
| `GET` | `/alerts/active` | active alerts |
| `GET` | `/env_temp` | inside / outside temperature |
| `POST` | `/login` | sign in → `{ user, token }` |
| `POST` | `/sms` | send an SMS through the gateway |
| `GET/POST/PATCH/DELETE` | `/sms/receivers` | SMS receivers for critical alerts |
| `POST` | `/api/users/me/password` | change your password |
| `GET` | `/health` | API + database status, thresholds |

The full collection is in
[`backend/replica-backend-node-js/postman_collections/Irbid_Silos_API.postman_collection.json`](backend/replica-backend-node-js/postman_collections/Irbid_Silos_API.postman_collection.json).

---

## 🧠 Reading logic

The timing and rules match the original site:

- **Automatic run:** every silo in ascending order, **24 s** per silo. The window includes the API request, so a silo takes exactly that long.
- **Fast scan:** on *Fast live reading* (`/fast-live-reading`) the run goes at **2 s per silo** (all 150 in about 5 minutes). A run that's already going speeds up in place, and leaving the page puts it back to 24 s.
- **Map animation:** the radar sweep only moves while an automatic run is active. Only critical silos keep pulsing, as an alarm.
- **Retries:** disconnected silos are read again afterwards, **12 s** per silo, up to **6 cycles**.
- **Manual:** tapping a silo sends a new request for its latest reading (at least 3 s of reading animation).
- **Resume:** a paused or interrupted run continues at the same silo, even after a page reload.
- **Schedules:** daily windows start and stop automatic runs.
- **Cable compensation (temporary):** a missing cable value is filled from the other cable and
  marked as *estimated* in the inspector.
- **Clear all caches** (Settings → Data): stops everything, wipes browser storage (except the theme),
  and opens the sign-in page. After signing in, every silo shows **awaiting reading** (wheat) until the run reads it again.

---

## 🌐 Public demo (GitHub Pages)

GitHub Pages hosts static files only, so the demo cannot reach the database. Instead:

1. `scripts/make-demo-snapshot.mjs` **reads** (GET only) the running API and saves its answers unchanged in
   `front_end/demo-data/snapshot.json`.
2. `npm run build:demo` builds the same app with `VITE_DEMO=true`. API calls are answered from the
   snapshot, so a silo or time missing from the snapshot gets the same empty answer the API would give,
   and all writes are refused. The demo code and data are **left out of the normal build**.
3. [`.github/workflows/deploy-demo.yml`](.github/workflows/deploy-demo.yml) runs the tests, builds the
   demo and publishes it to Pages on every push to `main`.

To refresh the demo data:

```bash
npm run dev                                  # API must be running
node scripts/make-demo-snapshot.mjs          # HISTORY_HOURS=48 by default
git add front_end/demo-data/snapshot.json && git commit -m "Refresh demo data" && git push
```

---

## 🔒 Security notes

- `.env` files are never committed. Use `.env.example` as the template.
- Set a long random `JWT_SECRET`, and change the default account passwords on every installation.
- The public demo has no backend, no logins and no write access.

---

## 👤 Credits

Developed by **Eng. Bashar Mohammad Zabadani** for the Jordan Silos and Supply General Company, Irbid site, in cooperation with iDEALCHiP.
