# Irbid Silos – frontend

Temperature monitoring for the Irbid site. Same battery of silos as the original
site (150 silos, same numbers and layout) and the same reading logic, with a new
animated interface. Every value on screen comes from the backend API.

## Run

```bash
npm install
npm run dev                  # http://localhost:5180 (backend expected on http://localhost:3000)
# optional: cp .env.example .env.local and set VITE_API_TARGET if the backend runs elsewhere
npm run build && npm run preview   # production build, same proxy
npm test                     # cable-compensation tests
```

The browser only calls same-origin paths (`/api/...`); Vite forwards them to
`VITE_API_TARGET` (default `http://localhost:3000`, the backend in
`../backend/replica-backend-node-js`). SMS goes through the backend (`/api/sms`), which
forwards it to the GSM gateway. From the project root, `npm run dev` starts both.

## Data rules

- **Readings are never stored in the browser.** They live in memory
  (`src/store/silos.ts`) and on start-up every silo is loaded from
  `/readings/avg/latest/by-silo-number`. A reload always shows the API's data.
- No sample, random or generated values anywhere. A missing reading is shown as
  missing/disconnected; reports and graphs keep gaps as gaps.
- All requests use `cache: 'no-store'` plus a `_t` cache-buster.
- **Clear all caches** (Settings → Data & cache) stops runs, cancels requests, empties
  memory, `localStorage`, `sessionStorage`, Cache Storage, service workers and
  IndexedDB, then reloads a fresh copy on the sign-in page. Nothing can write data
  back during the clear (`src/lib/clearCaches.ts`).
- `localStorage` holds only settings under the `irbid-silos:` prefix (login, theme,
  schedules, sync settings, position of a paused automatic run). Any other key on
  this origin is removed at start-up.

## Temporary cable compensation

`src/lib/compensation.ts` (unchanged from the original site, same tests):
a disconnected sensor shows the average of the nearest working sensors on that
cable (or the nearest one at the ends), and a fully disconnected cable shows the
working cable's readings. All values are real API readings. Set
`TEMPORARY_SENSOR_COMPENSATION = false` once the cables are repaired.

## Where things are

| Area | File |
| --- | --- |
| Silo layout (numbers, groups, rows) | `src/config/layout.ts` |
| Endpoints, timings (24 s/silo, 6 retry cycles…) | `src/config/api.ts` |
| Manual / automatic reading engine | `src/store/scan.ts` |
| Daily schedules | `src/store/schedules.ts` |
| Hourly push to the main system (off until URLs are set) | `src/store/mainSync.ts` |
| API services | `src/services/*` |
| Silo map and animations | `src/components/silo/SiloMap.tsx` |

The reading engine is a single controller outside React, so changing pages never
stops or duplicates an automatic run, and a run resumes after a reload.
