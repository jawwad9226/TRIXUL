# Swaym Yatri — Stage 4 Group-Mate Handoff Guide

> **Universal Client Transition:** Move toward `Swaym-Yatri/Expo-App/` (Expo for Android, iOS, and web). Keep the existing Next.js PWA (`app/`, `components/TransitDashboard.jsx`, `lib/api.js`) available as the web fallback until Expo feature parity and deployments are verified; do not remove or freeze either client during the transition.

---

## 1. 3-Step Quickstart

1. **Start the TRIXUL Backend (`Backend/`):**
   ```bash
   cd Backend
   source venv/bin/activate
   python manage.py migrate && python manage.py seed_trixul
   python manage.py runserver 0.0.0.0:8000
   ```
2. **Configure `Swaym-Yatri/.env`:**
   ```env
   API_BASE_URL=http://localhost:8000
   NEXT_PUBLIC_MAP_TILE_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
   ```
   *(For live deployment testing, set `API_BASE_URL=https://trixul.onrender.com`.)*
3. **Run the existing Next.js web fallback:**
   ```bash
   cd Swaym-Yatri
   npm install
   npm run dev   # Opens at http://localhost:3000
   ```
4. **Run or export the Expo Universal client:**
   ```bash
   cd Swaym-Yatri/Expo-App
   npm install
   npm run web
   npm run build:web
   ```
   Expo reads API/map configuration from `Expo-App/.env` or the parent `Swaym-Yatri/.env`. Android standalone builds also need a restricted `ANDROID_GOOGLE_MAPS_API_KEY`.

---

## 2. Locked Public API Contract (`AllowAny`, Read-Only)

> **STRICT BOUNDARY:** Only call `/api/v1/public/*` endpoints. **NEVER** call `/api/v1/admin/*`, `/api/v1/auth/login/`, or `/api/v1/ticketing/*` from `Swaym-Yatri/`. Public endpoints are sanitized (no conductor IDs/names, JWTs, or shift revenue).

### A. `GET /api/v1/public/stops/` (optional `?q=<search>`)
```json
{
  "data_source": "live",
  "stops": [
    {
      "stop_id": "STP-AKL",
      "stop_name": "Akola Bus Stand",
      "name": "Akola Bus Stand",
      "code": "STP-AKL",
      "latitude": 20.7002,
      "longitude": 77.0022
    }
  ]
}
```

### B. `GET /api/v1/public/routes/`
Supports optional `?origin=<stop_id>&destination=<stop_id>` (or `origin_stop_id` / `destination_stop_id`) and `?q=<search>`.
```json
{
  "data_source": "live",
  "routes": [
    {
      "route_id": "route-102",
      "route_name": "Akola - Bhusawal Express",
      "origin_stop_id": "STP-AKL",
      "destination_stop_id": "STP-BSL",
      "stop_count": 4,
      "active_bus_count": 1,
      "stops": [
        { "stop_id": "STP-AKL", "stop_name": "Akola Bus Stand", "name": "Akola Bus Stand", "code": "STP-AKL", "latitude": 20.7002, "longitude": 77.0022, "sequence": 1, "distance_km": 0.0 }
      ],
      "fares": [
        { "from_stop_id": "STP-AKL", "to_stop_id": "STP-SHG", "fare": "73.75" }
      ],
      "concessions": {
        "mahila_sanman_discount_pct": 50,
        "senior_citizen_75_plus_free": true,
        "child_discount_pct": 50,
        "midday_discount_pct": 0.0,
        "notes": "Mahila Sanman Yojana 50% off; Senior Citizens (75+) free; Children (5-12) 50% off."
      }
    }
  ]
}
```
*(Detail view is also available at `GET /api/v1/public/routes/<route_id>/`.)*

### C. `GET /api/v1/public/buses/live/` (optional `?route_id=<id>&destination_stop_id=<id>`)
```json
{
  "data_source": "live",
  "buses": [
    {
      "bus_id": "bus-101",
      "bus_registration": "MH-30-AB-1234",
      "route_id": "route-102",
      "current_stop_id": "STP-AKL",
      "current_stop_name": "Akola Bus Stand",
      "next_stop_id": "STP-SHG",
      "next_stop_name": "Shegaon Bus Stand",
      "eta_minutes": 42,
      "latitude": 20.7095,
      "longitude": 76.9981,
      "speed_kmh": 45.5,
      "last_updated_at": "2026-12-03T12:30:00Z",
      "is_stale": false,
      "data_source": "live",
      "passenger_count": 18,
      "capacity_total": 56,
      "crowd_status": "LOW",
      "crowdedness_level": "green",
      "crowdedness_label": "Seats Available"
    }
  ]
}
```
**Crowd-Sense Tiers (`crowd_status` vs 45 seated + 11 standing = 56 cap):**
- `LOW` (`<= 35` passengers)
- `MODERATE` (`36–45` passengers)
- `FULL` (`46–56` passengers)
- `OVERLOAD` (`>= 57` passengers)

*(Stop-specific PostGIS ETA is also available at `GET /api/v1/public/buses/<bus_id>/eta/?stop_id=<stop_id>`.)*

---

## 3. Commuter Search and Live Tracking Flow

Implemented in `components/TransitDashboard.jsx` with compact responsive layout in `app/globals.css`:

1. **From** and **To** stop selectors stack vertically across desktop and mobile, with the swap button centred between them.
2. Submitting a search renders a flat list of active buses for matching routes (`sortedSearchBuses` keyed cleanly by `${route_id}-${bus_id}`).
3. Bus rows appear immediately when route and live-bus responses arrive; stop-specific ETA requests run in the background with stale-request cancellation (`searchRequestRef`) and sort buses with available ETAs first.
4. Selecting a bus opens the route detail view (stop timeline, GPS freshness badge, occupancy/capacity, and **Back to buses** navigation).

---

## 4. Team & Git Hygiene Rules (For Harsh)

1. **Sync cleanly after PR merge:** Reset/rebase `harsh` cleanly from updated `origin/main` before starting new commits.
2. **Scoped edits only:** Keep passenger-client changes inside `Swaym-Yatri/`; preserve the Next.js fallback while Expo parity is verified.
3. **Never run workspace-wide Prettier:** Do **not** auto-format `Admin-Dashboard/`, `ETM-Interface/`, `Backend/`, or root Markdown files (`README.md`, `MASTER_EXECUTION_LOG.md`).
4. **Preserve theme & contracts:** Keep TRIXUL green (`#1f6b43` / `--green`) and never introduce mock arrays or `/api/v1/admin/*` calls.

---

## 5. Locked QR Boarding Pass Payload Schema

Keep digital boarding pass QR payloads in this exact structure so offline ETM verification remains compatible:

```json
{
  "ticket_id": "PASS-20261203-9F4A12",
  "route_id": "route-102",
  "origin_stop_id": "STP-AKL",
  "destination_stop_id": "STP-SHG",
  "passenger_breakdown": {
    "adult_male": 1,
    "women": 1,
    "senior_citizen": 0,
    "child": 0
  },
  "fare_paid": 110.63,
  "issued_at": "2026-12-03T13:10:00Z",
  "expires_at": "2026-12-03T19:10:00Z",
  "signature": "hmac-sha256-hex-digest"
}
```

---

## 6. Ordered Remaining Stage 4 Checklist

- [ ] **(a) Reduce per-stop 10s `/eta/` fan-out:** Replace per-stop parallel `/eta/` polling in route detail view once Backend Stage 5 unified `ETAService` exposes consolidated stop ETAs.
- [x] **(b) Auto-poll search `results` screen:** Refresh active bus availability and ETAs every 10 seconds; cancel stale searches and abort in-flight work when leaving or unmounting.
- [x] **(c) Render 4-tier `crowd_status` badge:** Derive and display `LOW` (`<=35`), `MODERATE` (`36–45`), `FULL` (`46–56`), and `OVERLOAD` (`>=57`) badges on commuter bus cards and route detail.
- [x] **(d) Live Map Tracking:** Install `leaflet` in `Swaym-Yatri/` and render backend bus/stop coordinates via `next/dynamic(..., { ssr: false })`; configure tiles with `NEXT_PUBLIC_MAP_TILE_URL`.
- [ ] **(e) Digital QR Boarding Pass UI:** Generate and display scannable QR codes using the locked schema in Section 5.
- [ ] **(f) Lost & Found Tab:** Commuter item-report form linked to `route_id` / `bus_id` / approximate boarding time (pending public backend endpoint contract).

---

## 7. Expo Universal Transition Status

- Expo now includes the searchable English/Hindi/Marathi everyday phrasebook, an animated illustrated how-to guide, and a persisted demo organization choice. The organization choice is local-only and does not filter backend results.
- Expo search results refresh every 10 seconds with stale-request cancellation, and Expo bus cards/route detail show the four crowd tiers.
- Expo uses Leaflet on web and `react-native-maps` on native for backend-provided bus/stop coordinates. Map tiles come from environment configuration; standalone Android builds need the restricted Google Maps key above.
- “Report an issue” and “Send a suggestion” are still saved only in device storage; there is no public submission endpoint wired up.
- Keep Next.js as fallback until web export, native device testing, backend connectivity, and feature parity are verified. QR issuance and Lost & Found remain blocked on backend contracts; ETA fan-out remains blocked on the unified ETA payload.
