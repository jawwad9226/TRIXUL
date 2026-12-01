# TRIXUL ETM Interface

The ETM app is a React Native application built with Expo for conductors. It supports Android, iOS, and web, and communicates with the deployed TRIXUL backend through one shared Axios service.

## Run the app

Requires Node.js 22.13 or newer. Install dependencies from this directory:

```sh
npm install
```

Start the platform you want:

```sh
npm start
npm run android
npm run ios
npm run web
```

The `*:lan` scripts start Expo in LAN mode and do not rewrite configuration files.

## Features

- Conductor authentication, shift review, and shift activation
- Ticket issuing with passenger categories, fare calculation, and payment method
- Offline ticket queue and batch sync when the API becomes reachable
- GPS telemetry, route progress, and bus status
- Ticket history and shift reconciliation
- Fleet visibility, road advisories, and emergency reporting
- A persistent bottom navigation bar for the main conductor screens

## Backend configuration

`app.config.js` reads `API_BASE_URL` from the `.env` file in this project root and defaults to `https://trixul.onrender.com`. To point at a local backend server, set `API_BASE_URL=http://localhost:8000` in `.env`:

```env
API_BASE_URL=https://trixul.onrender.com
```

`EXPO_PUBLIC_API_BASE_URL` and `EXPO_PUBLIC_API_URL` remain accepted as compatibility aliases. After changing `.env`, restart Expo and clear its cache if the old value remains (`npx expo start --clear`). Do not put credentials or private keys in client env variables; Expo embeds them in the client app.

The API service uses a request timeout, bearer-token storage, and token refresh. The app checks `/api/v1/health/` with a lightweight HEAD request at startup and periodically, shows a warning when the API is unavailable, and reports when the connection returns.

## API endpoints used

| Endpoint                                | Method   | Purpose                                        |
| --------------------------------------- | -------- | ---------------------------------------------- |
| `/api/v1/auth/login/`                   | POST     | Verify conductor ID and retrieve shift         |
| `/api/v1/auth/refresh/`                 | POST     | Refresh the stored access token                |
| `/api/v1/routes/{id}/`                  | GET      | Load route and stop details                    |
| `/api/v1/telemetry/heartbeat/`          | POST     | Send location and shift telemetry              |
| `/api/v1/ticketing/issue/`              | POST     | Issue a ticket                                 |
| `/api/v1/sync/batch/`                   | POST     | Sync queued tickets                            |
| `/api/v1/ticketing/shift/{id}/summary/` | GET      | Load shift summary and tickets                 |
| `/api/v1/admin/`                        | GET/POST | Dispatch, fleet, fare, and incident operations |

## Main project areas

- `src/navigation/` — app screen registry and stack navigation
- `src/screens/` — conductor workflows
- `src/components/` — shared UI and connection-status banner
- `src/services/api.js` — API base URL, authentication, and backend requests
- `src/services/storage.js` — local session and offline data storage
- `src/store/` — Redux state

The backend endpoint paths and payloads remain defined by the TRIXUL Django API, including conductor login, routes, ticketing, telemetry, and shift administration.
