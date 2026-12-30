# TRIXUL Security Review

Static security review findings for the TRIXUL repository. No files were modified as part of the review.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🔴 CRITICAL | `Backend/core/views.py` | 123-325 | Unauthenticated administrative endpoints allow unrestricted access to fleet, shifts, revenue, routes, stops, and fare controls. | 10/10 |
| 2 | 🔴 CRITICAL | `Backend/core/settings.py` | 15-18 | A public fallback Django `SECRET_KEY` enables token/signature forgery if production is deployed without a configured secret. | 10/10 |
| 3 | 🟠 HIGH | `Backend/core/serializers.py` | 5-16 | Conductor login issues JWTs based only on a supplied employee ID; predictable seeded IDs make impersonation feasible. | 10/10 |
| 4 | 🟠 HIGH | `Backend/core/settings.py` | 35-52 | CORS allows all origins by default while credentials are enabled, exposing cross-origin requests to arbitrary websites. | 9/10 |
| 5 | 🟠 HIGH | `Backend/core/serializers.py` | 47-75 | Ticket APIs accept negative passenger counts and fares, which can corrupt passenger and revenue data. | 10/10 |
| 6 | 🟠 HIGH | `Backend/core/views.py` | 69-102 | Telemetry and ticketing mutations do not consistently bind the supplied shift to the authenticated employee, allowing records to be attached to another shift. | 9/10 |

## Details and recommended remediation

1. **Administrative access control:** Admin handlers explicitly disable authentication and permissions. Require authenticated users with an explicit admin role for every `/api/v1/admin/*` endpoint, enforce object-level authorization, and add authorization tests. Related routes are declared in `Backend/core/urls.py` (lines 25-54).
2. **Fallback signing secret:** Remove the insecure default and fail startup when `SECRET_KEY` is absent or insufficient. Use a unique secret per environment; rotate it if the fallback was ever deployed.
3. **Conductor authentication:** Require a real authentication factor, such as a password or verified OTP/device credential. Do not issue JWTs solely because an employee identifier exists.
4. **CORS configuration:** Disable allow-all origins by default and configure an explicit trusted-origin allowlist. Enable credentialed CORS only where required.
5. **Ticket input validation:** Require `passenger_count >= 1` and `total_fare >= 0`; compute or validate fares server-side against applicable route/stop fare rules.
6. **Shift ownership:** Derive the active shift from the authenticated employee and reject mismatched or invalid shift IDs. Remove any fallback that selects the first active shift in mutation paths.
