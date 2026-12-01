# ETM backend integration

The ETM frontend uses `src/services/api.js` as its single API client. It preserves the TRIXUL Django endpoint paths and adds the stored bearer token to requests that need authentication.

## Base URL

Expo loads environment values from the `.env` file at the ETM project root. Set `EXPO_PUBLIC_API_BASE_URL` in that root `.env` file (`http://localhost:8000` locally, or `https://trixul.onrender.com` for cloud) and restart Expo. `EXPO_PUBLIC_API_URL` is supported as a compatibility alias. Nested `.env` files are not read by Expo for this app.

The app's `start:lan`, `android:lan`, `ios:lan`, and `web:lan` scripts only select Expo's LAN connection mode; they do not edit the environment file.

## Existing API contract

- `POST /api/v1/auth/login/` with `{ "emp_id": "..." }`
- `POST /api/v1/auth/refresh/` with `{ "refresh": "..." }`
- `GET /api/v1/routes/{route_id}/`
- `POST /api/v1/telemetry/heartbeat/`
- `POST /api/v1/ticketing/issue/`
- `POST /api/v1/sync/batch/`
- `GET /api/v1/ticketing/shift/{shift_id}/summary/`
- Admin and fleet endpoints under `/api/v1/admin/`

Payloads are kept in snake_case to match the Django API. When adding an endpoint, update the shared `api.js` service rather than creating a second client.

## Connection and error behavior

`checkBackendConnection()` requests `HEAD /api/v1/health/` with an eight-second timeout. Timeout, network, and non-success responses are reported as unavailable. The app checks at startup and every 30 seconds, offers a manual retry, and displays a short connection-restored message after recovery. API requests have a ten-second timeout and user-facing errors distinguish rejected credentials, server failures, timeouts, and network failures.

Do not place secrets in `EXPO_PUBLIC_*` variables; Expo embeds those values in the client bundle.
