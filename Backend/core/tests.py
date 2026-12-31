import importlib.util
import io
import json
import os
import urllib.error
from datetime import timedelta
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch

from django.contrib.auth.hashers import check_password, make_password
from django.contrib.gis.geos import Point
from django.core.cache import cache
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings
from django.urls import URLPattern, URLResolver, get_resolver
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from .authentication import EmployeeJWTAuthentication
from .eta_service import COOLDOWN_KEY, MAPPLS_PROVIDER, ROUTE_LOCK_PREFIX
from .models import (
    Bus,
    BusLocation,
    Employee,
    ExternalApiUsage,
    FareRule,
    Incident,
    Route,
    RouteSegmentTravelTime,
    RouteStop,
    Shift,
    Stop,
)


def _mock_world_routes_response(
    legs,
    route_duration_s=None,
    route_typical_s=None,
    traffic_estimated=True,
    traffic_basis=None,
    rate_limit_remaining=49000,
):
    total_dur = route_duration_s if route_duration_s is not None else sum(leg["durationS"] for leg in legs)
    route_obj = {
        "durationS": total_dur,
        "distanceM": sum(leg.get("distanceM", 10400) for leg in legs),
        "trafficEstimated": traffic_estimated,
        "legs": legs,
    }
    if route_typical_s is not None:
        route_obj["durationTypicalS"] = route_typical_s
    if traffic_basis is not None:
        route_obj["trafficBasis"] = traffic_basis

    body = json.dumps({"routes": [route_obj]}).encode("utf-8")
    cm = MagicMock()
    resp = cm.__enter__.return_value
    resp.read.return_value = body
    resp.headers = {"X-RateLimit-Remaining": str(rate_limit_remaining)} if rate_limit_remaining is not None else {}
    cm.__exit__.return_value = False
    return cm


@override_settings(MAPPLS_ETA_ENABLED=False, MAPPLS_WORLD_API_KEY="")
class Stage51MapplsWorldEtaAndResolveTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.conductor = Employee.objects.create(
            emp_id="cond-test-1",
            name="Test Conductor",
            role="Conductor",
            contact="9000000001",
        )
        self.admin = Employee.objects.create(
            emp_id="admin-test-1",
            name="Test Admin",
            role="Admin",
            contact="9000000002",
        )
        self.bus = Bus.objects.create(
            bus_id="bus-test-1",
            registration_number="MH-30-TS-0001",
            capacity_total=56,
        )
        self.route = Route.objects.create(route_id="route-test-eta", route_name="Test Corridor")

        # Straight East-West corridor at ~20.7N (~10.413 km per 0.1 deg lon)
        self.s1 = Stop.objects.create(stop_id="STP-1", stop_name="Stop One", gps_location=Point(77.0, 20.7, srid=4326))
        self.s2 = Stop.objects.create(stop_id="STP-2", stop_name="Stop Two", gps_location=Point(77.1, 20.7, srid=4326))
        self.s3 = Stop.objects.create(stop_id="STP-3", stop_name="Stop Three", gps_location=Point(77.2, 20.7, srid=4326))
        self.s4 = Stop.objects.create(stop_id="STP-4", stop_name="Stop Four", gps_location=Point(77.3, 20.7, srid=4326))

        for seq, (stop, dist) in enumerate([(self.s1, 0.0), (self.s2, 10.4), (self.s3, 20.8), (self.s4, 31.2)], 1):
            RouteStop.objects.create(route=self.route, stop=stop, sequence=seq, distance_km=dist)

        self.shift = Shift.objects.create(
            shift_id="shift-test-eta",
            emp=self.conductor,
            bus=self.bus,
            route=self.route,
            status="Active",
        )
        # Bus at 70% along Stop 1 -> Stop 2
        self.loc = BusLocation.objects.create(
            shift=self.shift,
            current_location=Point(77.07, 20.7, srid=4326),
            speed=40.0,
            timestamp=timezone.now(),
        )
        self.incident = Incident.objects.create(
            incident_id="INC-TEST-1",
            shift=self.shift,
            severity="SOS",
            message="Breakdown near Stop 1",
            status="OPEN",
            timestamp=timezone.now(),
        )

    def tearDown(self):
        cache.clear()

    def _auth_header(self, employee):
        token = str(RefreshToken.for_user(employee).access_token)
        return f"Bearer {token}"

    @override_settings(
        MAPPLS_ETA_ENABLED=True,
        MAPPLS_WORLD_API_KEY="msk_test_key_123",
        MAPPLS_DAILY_BUDGET=100,
        ETA_BUS_SPEED_FACTOR=1.15,
        ETA_BASE_DWELL_SECONDS=60,
    )
    @patch("core.eta_service.urllib.request.urlopen")
    def test_world_request_shape_1call_waypoints_bus_calibration_and_no_fake_leg_typical(self, mock_urlopen):
        # Legs intentionally omit durationTypicalS while route has durationTypicalS=1750
        mock_urlopen.return_value = _mock_world_routes_response(
            legs=[
                {"durationS": 600, "distanceM": 10400},
                {"durationS": 900, "distanceM": 10400},
                {"durationS": 600, "distanceM": 10400},
            ],
            route_duration_s=2100,
            route_typical_s=1750,
            traffic_estimated=True,
        )

        resp = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/")
        self.assertEqual(resp.status_code, 200)
        # 1 multi-waypoint call populates ALL 3 segments
        self.assertEqual(mock_urlopen.call_count, 1)

        req = mock_urlopen.call_args_list[0].args[0]
        self.assertEqual(req.full_url, "https://api.mappls.world/v1/routes")
        self.assertEqual(req.get_method(), "POST")
        # Header dict in urllib capitalizes first char / lowers rest in Request.header_items()
        headers = {k.lower(): v for k, v in req.header_items()}
        self.assertEqual(headers["x-mappls-key"], "msk_test_key_123")

        payload = json.loads(req.data.decode("utf-8"))
        self.assertEqual(payload["origin"], {"lat": 20.7, "lng": 77.0})
        self.assertEqual(payload["destination"], {"lat": 20.7, "lng": 77.3})
        self.assertEqual(payload["waypoints"], [{"lat": 20.7, "lng": 77.1}, {"lat": 20.7, "lng": 77.2}])
        self.assertEqual(payload["profile"], "car")
        self.assertEqual(payload["alternatives"], 0)
        self.assertRegex(payload["departAt"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")

        # Bus at 70% between Stop 1 -> Stop 2 MUST keep Stop 2 first in upcoming_stops
        upcoming = resp.data["upcoming_stops"]
        self.assertEqual([u["stop_id"] for u in upcoming], ["STP-2", "STP-3", "STP-4"])
        self.assertAlmostEqual(upcoming[0]["distance_km"], 3.124, delta=0.15)
        # 600s * 1.15 = 690s; 30% remaining = 207s -> ceil(207/60) = 4 min
        self.assertEqual(upcoming[0]["eta_minutes"], 4)
        # Next: 207 + 60 dwell + (900 * 1.15 = 1035) = 1302s -> ceil(1302/60) = 22 min
        self.assertEqual(upcoming[1]["eta_minutes"], 22)

        self.assertEqual(resp.data["stop_id"], "STP-2")
        self.assertEqual(resp.data["eta_source"], "mappls_world_car")
        self.assertEqual(resp.data["attribution"], "ETA powered by Mappls")
        self.assertEqual(resp.data["traffic_basis"], "estimated")
        self.assertEqual(resp.data["congestion_scope"], "route")
        self.assertAlmostEqual(resp.data["congestion_ratio"], 1.2, places=3)

        # Missing per-leg durationTypicalS MUST store None in DB (no fabricated per-leg scaling!)
        seg12 = RouteSegmentTravelTime.objects.get(from_stop=self.s1, to_stop=self.s2)
        self.assertIsNone(seg12.typical_duration_seconds)
        self.assertAlmostEqual(seg12.route_congestion_ratio, 1.2, places=3)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_WORLD_API_KEY="msk_test_key_123", MAPPLS_DAILY_BUDGET=100)
    @patch("core.eta_service.urllib.request.urlopen")
    def test_27_stop_overlapping_chunking_and_leg_congestion_scope(self, mock_urlopen):
        big_route = Route.objects.create(route_id="route-big-27", route_name="27-Stop Corridor")
        big_stops = []
        for idx in range(27):
            s = Stop.objects.create(
                stop_id=f"BSTP-{idx + 1}",
                stop_name=f"Big Stop {idx + 1}",
                gps_location=Point(75.0 + idx * 0.05, 20.7, srid=4326),
            )
            big_stops.append(s)
            RouteStop.objects.create(route=big_route, stop=s, sequence=idx + 1, distance_km=idx * 5.0)

        big_bus = Bus.objects.create(bus_id="bus-big-27", registration_number="MH-30-BG-0027", capacity_total=56)
        big_shift = Shift.objects.create(
            shift_id="shift-big-27",
            emp=self.conductor,
            bus=big_bus,
            route=big_route,
            status="Active",
        )
        BusLocation.objects.create(
            shift=big_shift,
            current_location=Point(75.025, 20.7, srid=4326),  # 50% between BSTP-1 and BSTP-2
            speed=40.0,
            timestamp=timezone.now(),
        )

        chunk1_legs = [{"durationS": 300, "durationTypicalS": 250, "distanceM": 5200} for _ in range(24)]
        chunk2_legs = [{"durationS": 300, "durationTypicalS": 250, "distanceM": 5200} for _ in range(2)]
        mock_urlopen.side_effect = [
            _mock_world_routes_response(chunk1_legs, route_duration_s=7200, route_typical_s=6000),
            _mock_world_routes_response(chunk2_legs, route_duration_s=600, route_typical_s=500),
        ]

        resp = self.client.get(f"/api/v1/public/buses/{big_bus.bus_id}/eta/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 2)

        p1 = json.loads(mock_urlopen.call_args_list[0].args[0].data.decode("utf-8"))
        p2 = json.loads(mock_urlopen.call_args_list[1].args[0].data.decode("utf-8"))
        # Chunk 1: BSTP-1 -> BSTP-25 (23 waypoints), Chunk 2 overlaps at BSTP-25 -> BSTP-27 (1 waypoint)
        self.assertEqual(len(p1["waypoints"]), 23)
        self.assertEqual(p1["origin"], {"lat": 20.7, "lng": 75.0})
        self.assertEqual(p1["destination"], {"lat": 20.7, "lng": 75.0 + 24 * 0.05})
        self.assertEqual(p2["origin"], p1["destination"])
        self.assertEqual(len(p2["waypoints"]), 1)
        self.assertEqual(p2["destination"], {"lat": 20.7, "lng": 75.0 + 26 * 0.05})

        self.assertEqual(len(resp.data["upcoming_stops"]), 26)
        self.assertEqual(resp.data["congestion_scope"], "leg")
        self.assertAlmostEqual(resp.data["congestion_ratio"], 1.2, places=3)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_WORLD_API_KEY="msk_test_key_123", MAPPLS_DAILY_BUDGET=1)
    @patch("core.eta_service.urllib.request.urlopen")
    def test_utc_daily_budget_atomic_cutoff_across_chunks(self, mock_urlopen):
        ExternalApiUsage.objects.all().delete()
        # 26 stops -> 2 chunks; daily budget 1 lets chunk 1 pass and blocks chunk 2
        big_route = Route.objects.create(route_id="route-budget-26", route_name="26-Stop Budget Route")
        for idx in range(26):
            s = Stop.objects.create(
                stop_id=f"BUD-{idx + 1}",
                stop_name=f"Bud Stop {idx + 1}",
                gps_location=Point(76.0 + idx * 0.05, 20.7, srid=4326),
            )
            RouteStop.objects.create(route=big_route, stop=s, sequence=idx + 1, distance_km=idx * 5.0)
        b = Bus.objects.create(bus_id="bus-bud-26", registration_number="MH-30-BD-0026", capacity_total=56)
        sh = Shift.objects.create(shift_id="shift-bud-26", emp=self.conductor, bus=b, route=big_route, status="Active")
        BusLocation.objects.create(
            shift=sh,
            current_location=Point(76.02, 20.7, srid=4326),
            speed=40.0,
            timestamp=timezone.now(),
        )
        mock_urlopen.return_value = _mock_world_routes_response(
            [{"durationS": 300, "distanceM": 5200} for _ in range(24)]
        )

        resp = self.client.get(f"/api/v1/public/buses/{b.bus_id}/eta/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)
        usage = ExternalApiUsage.objects.get(provider=MAPPLS_PROVIDER, usage_date=timezone.now().date())
        self.assertEqual(usage.request_count, 1)
        self.assertEqual(resp.data["upcoming_stops"][0]["eta_source"], "mappls_world_car")
        self.assertEqual(resp.data["upcoming_stops"][-1]["eta_source"], "kinematic")
        self.assertEqual(resp.data["eta_source"], "mixed")

    @override_settings(
        MAPPLS_ETA_ENABLED=True,
        MAPPLS_WORLD_API_KEY="msk_test_key_123",
        MAPPLS_SEGMENT_CACHE_TTL_SECONDS=900,
        MAPPLS_MAX_STALE_SECONDS=21600,
        MAPPLS_MIN_REMAINING_QUOTA=5,
    )
    @patch("core.eta_service.urllib.request.urlopen")
    def test_l1_l2_cache_max_stale_and_ratelimit_cooldown(self, mock_urlopen):
        mock_urlopen.return_value = _mock_world_routes_response(
            [{"durationS": 600, "distanceM": 10400} for _ in range(3)],
            rate_limit_remaining=3,  # Below per-minute threshold 5
        )
        with self.assertLogs("core.eta_service", level="WARNING"):
            r1 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)
        self.assertTrue(bool(cache.get(COOLDOWN_KEY)))

        # L1 hit
        r2 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)

        # Clear L1 -> L2 hit
        cache.clear()
        r3 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)

        # Expire L2 within MAX_STALE_SECONDS on cooldown -> uses stale L2
        now = timezone.now()
        RouteSegmentTravelTime.objects.filter(from_stop=self.s1, to_stop=self.s2).update(
            fetched_at=now - timedelta(seconds=300),
            expires_at=now - timedelta(seconds=10),
        )
        cache.clear()
        cache.set(COOLDOWN_KEY, "1", timeout=300)
        r4 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r4.data["upcoming_stops"][0]["eta_source"], "mappls_world_car")

        # Age L2 past MAX_STALE_SECONDS -> drops stale L2 and falls back to kinematic
        RouteSegmentTravelTime.objects.filter(from_stop=self.s1, to_stop=self.s2).update(
            fetched_at=now - timedelta(seconds=25000),
            expires_at=now - timedelta(seconds=24000),
        )
        cache.clear()
        cache.set(COOLDOWN_KEY, "1", timeout=300)
        r5 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r5.data["upcoming_stops"][0]["eta_source"], "kinematic")

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_WORLD_API_KEY="msk_super_secret_99999")
    @patch("core.eta_service.urllib.request.urlopen")
    def test_error_fallback_and_secret_redaction_in_logs(self, mock_urlopen):
        secret_hdrs = {"X-Mappls-Key": "msk_super_secret_99999"}
        for side_eff in (
            urllib.error.HTTPError("https://api.mappls.world/v1/routes", 401, "msk_super_secret_99999", secret_hdrs, io.BytesIO(b"")),
            urllib.error.HTTPError("https://api.mappls.world/v1/routes", 429, "Rate limit msk_super_secret_99999", secret_hdrs, io.BytesIO(b"")),
            TimeoutError("timeout msk_super_secret_99999"),
        ):
            cache.clear()
            mock_urlopen.side_effect = side_eff
            with self.assertLogs("core.eta_service", level="WARNING") as cm:
                resp = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.data["eta_source"], "kinematic")
            self.assertIsNone(resp.data["attribution"])
            self.assertTrue(bool(cache.get(COOLDOWN_KEY)))
            joined = "\n".join(cm.output)
            self.assertNotIn("msk_super_secret_99999", joined)
            self.assertNotIn("X-Mappls-Key", joined)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_WORLD_API_KEY="msk_test_key_123")
    @patch("core.eta_service.urllib.request.urlopen")
    def test_route_lock_prevents_concurrent_refresh_and_live_caps_at_1(self, mock_urlopen):
        mock_urlopen.return_value = _mock_world_routes_response(
            [{"durationS": 600, "distanceM": 10400} for _ in range(3)]
        )

        # Hold route-level L1 lock -> skips Mappls call cleanly
        cache.set(f"{ROUTE_LOCK_PREFIX}:{self.route.route_id}", "1", timeout=10)
        r_locked = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/")
        self.assertEqual(r_locked.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 0)
        self.assertEqual(r_locked.data["eta_source"], "kinematic")

        # Release lock -> buses/live/ uses max_live_fetches=1 (single multi-waypoint call)
        cache.clear()
        RouteSegmentTravelTime.objects.all().delete()
        r_live = self.client.get(f"/api/v1/public/buses/live/?route_id={self.route.route_id}")
        self.assertEqual(r_live.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_WORLD_API_KEY="msk_test_key_123")
    @patch("core.eta_service.urllib.request.urlopen")
    def test_heartbeat_never_calls_mappls(self, mock_urlopen):
        payload = {
            "shift_id": self.shift.shift_id,
            "latitude": 20.7,
            "longitude": 77.07,
            "speed": 40.0,
            "timestamp": timezone.now().isoformat(),
        }
        resp = self.client.post(
            "/api/v1/telemetry/heartbeat/",
            payload,
            format="json",
            HTTP_AUTHORIZATION=self._auth_header(self.conductor),
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 0)
        self.assertEqual(resp.data["next_stop"], "Stop Two")

    def test_passed_stop_returns_zero_and_no_sensitive_fields(self):
        resp = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-1")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["passed"])
        self.assertEqual(resp.data["distance_km"], 0.0)
        self.assertEqual(resp.data["eta_minutes"], 0)
        for forbidden in ("X-Mappls-Key", "access_token", "conductor_name", "emp_id", "total_fare"):
            self.assertNotIn(forbidden, json.dumps(resp.data))

    def test_resolve_incident_rbac_and_transitions(self):
        url = f"/api/v1/admin/incidents/{self.incident.incident_id}/resolve/"

        # Unauthenticated -> 401
        self.assertEqual(self.client.patch(url).status_code, 401)

        # Conductor JWT -> 403
        self.assertEqual(
            self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.conductor)).status_code,
            403,
        )

        # Missing incident -> 404
        self.assertEqual(
            self.client.patch(
                "/api/v1/admin/incidents/INC-DOES-NOT-EXIST/resolve/",
                HTTP_AUTHORIZATION=self._auth_header(self.admin),
            ).status_code,
            404,
        )

        # OPEN -> RESOLVED -> 200
        ok_resp = self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.admin))
        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.data["incident_status"], "RESOLVED")
        self.assertEqual(ok_resp.data["resolved_by"], self.admin.emp_id)
        self.assertFalse(ok_resp.data["already_resolved"])
        first_resolved_at = ok_resp.data["resolved_at"]

        # Idempotent repeat -> 200 preserving original timestamp
        repeat_resp = self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.admin))
        self.assertEqual(repeat_resp.status_code, 200)
        self.assertTrue(repeat_resp.data["already_resolved"])
        self.assertEqual(repeat_resp.data["resolved_at"], first_resolved_at)

        # ACKNOWLEDGED -> RESOLVED -> 200
        inc2 = Incident.objects.create(
            incident_id="INC-TEST-2",
            shift=self.shift,
            severity="WARNING",
            message="Traffic diversion",
            status="ACKNOWLEDGED",
            timestamp=timezone.now(),
        )
        ack_to_res = self.client.patch(
            f"/api/v1/admin/incidents/{inc2.incident_id}/resolve/",
            HTTP_AUTHORIZATION=self._auth_header(self.admin),
        )
        self.assertEqual(ack_to_res.status_code, 200)
        self.assertEqual(ack_to_res.data["incident_status"], "RESOLVED")


def _iter_url_patterns(patterns, prefix=""):
    for entry in patterns:
        raw = f"{prefix}{entry.pattern}"
        if isinstance(entry, URLResolver):
            yield from _iter_url_patterns(entry.url_patterns, raw)
        elif isinstance(entry, URLPattern):
            yield raw, entry


class P0AdminAuthAndRbacTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin_password = "StrongAdminPassword!2026"
        self.conductor = Employee.objects.create(
            emp_id="cond-rbac-1",
            name="RBAC Conductor",
            role="Conductor",
            contact="9000000011",
        )
        self.conductor_other = Employee.objects.create(
            emp_id="cond-rbac-2",
            name="Other Conductor",
            role="Conductor",
            contact="9000000012",
        )
        self.admin = Employee.objects.create(
            emp_id="admin-rbac-1",
            name="RBAC Admin",
            role="Admin",
            contact="9000000013",
            password=make_password(self.admin_password),
        )
        self.admin_no_pw = Employee.objects.create(
            emp_id="admin-nopw-1",
            name="Unconfigured Admin",
            role="Admin",
            contact="9000000014",
            password=None,
        )
        self.bus = Bus.objects.create(
            bus_id="bus-rbac-1",
            registration_number="MH-30-RB-0001",
            capacity_total=56,
        )
        self.bus2 = Bus.objects.create(
            bus_id="bus-rbac-2",
            registration_number="MH-30-RB-0002",
            capacity_total=56,
        )
        self.stop1 = Stop.objects.create(
            stop_id="STP-RBAC-1",
            stop_name="RBAC Stop 1",
            gps_location=Point(77.0, 20.7, srid=4326),
        )
        self.stop2 = Stop.objects.create(
            stop_id="STP-RBAC-2",
            stop_name="RBAC Stop 2",
            gps_location=Point(77.1, 20.7, srid=4326),
        )
        self.route = Route.objects.create(route_id="route-rbac-1", route_name="RBAC Route")
        RouteStop.objects.create(route=self.route, stop=self.stop1, sequence=1, distance_km=0.0)
        RouteStop.objects.create(route=self.route, stop=self.stop2, sequence=2, distance_km=10.4)
        FareRule.objects.create(route=self.route, base_fare="10.00", per_km_rate="1.50")
        self.shift = Shift.objects.create(
            shift_id="shift-rbac-1",
            emp=self.conductor,
            bus=self.bus,
            route=self.route,
            status="Active",
        )
        self.incident = Incident.objects.create(
            incident_id="INC-RBAC-1",
            shift=self.shift,
            severity="SOS",
            message="RBAC SOS test",
            status="OPEN",
            timestamp=timezone.now(),
        )

    def tearDown(self):
        cache.clear()

    def _auth_header(self, employee):
        token = str(RefreshToken.for_user(employee).access_token)
        return f"Bearer {token}"

    def _concrete_admin_path(self, raw_pattern):
        return (
            "/"
            + raw_pattern.replace("<str:shift_id>", self.shift.shift_id)
            .replace("<str:incident_id>", self.incident.incident_id)
            .replace("<str:route_id>", self.route.route_id)
            .replace("<str:stop_id>", self.stop1.stop_id)
        )

    def test_all_admin_routes_require_authentication_dynamically(self):
        admin_routes = []
        for raw, entry in _iter_url_patterns(get_resolver().url_patterns):
            if raw.startswith("api/v1/admin/") and raw != "api/v1/admin/auth/login/":
                admin_routes.append((raw, entry))

        self.assertGreaterEqual(len(admin_routes), 15)

        for raw, entry in admin_routes:
            view_cls = getattr(entry.callback, "view_class", None)
            self.assertIsNotNone(view_cls, f"Missing CBV for {raw}")
            methods = [m for m in ("get", "post", "put", "patch", "delete") if hasattr(view_cls, m)]
            self.assertTrue(methods, f"No HTTP handlers found on {view_cls.__name__}")
            path = self._concrete_admin_path(raw)
            for method in methods:
                resp = getattr(self.client, method)(path)
                self.assertEqual(
                    resp.status_code,
                    401,
                    f"Expected 401 for unauthenticated {method.upper()} {path}, got {resp.status_code}",
                )

        # Stage 1-2 ETM routes also require auth
        for method, path in (
            ("get", f"/api/v1/routes/{self.route.route_id}/"),
            ("post", "/api/v1/telemetry/heartbeat/"),
            ("post", "/api/v1/ticketing/issue/"),
            ("post", "/api/v1/sync/batch/"),
            ("get", f"/api/v1/ticketing/shift/{self.shift.shift_id}/summary/"),
        ):
            resp = getattr(self.client, method)(path)
            self.assertEqual(resp.status_code, 401, f"Expected 401 for {method.upper()} {path}")

        # Public routes remain AllowAny
        self.assertEqual(self.client.get("/api/v1/health/").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/stops/").status_code, 200)

    def test_passwordless_login_rejects_admin_and_allows_conductor(self):
        cond_resp = self.client.post("/api/v1/auth/login/", {"emp_id": self.conductor.emp_id}, format="json")
        self.assertEqual(cond_resp.status_code, 200)
        self.assertIn("access", cond_resp.data)
        self.assertIn("refresh", cond_resp.data)

        admin_resp = self.client.post("/api/v1/auth/login/", {"emp_id": self.admin.emp_id}, format="json")
        self.assertEqual(admin_resp.status_code, 403)

    def test_admin_login_validation_refresh_and_rate_limit(self):
        bad_pw = self.client.post(
            "/api/v1/admin/auth/login/",
            {"emp_id": self.admin.emp_id, "password": "wrong-password"},
            format="json",
        )
        self.assertEqual(bad_pw.status_code, 401)

        cond_attempt = self.client.post(
            "/api/v1/admin/auth/login/",
            {"emp_id": self.conductor.emp_id, "password": self.admin_password},
            format="json",
        )
        self.assertEqual(cond_attempt.status_code, 401)

        nopw_attempt = self.client.post(
            "/api/v1/admin/auth/login/",
            {"emp_id": self.admin_no_pw.emp_id, "password": self.admin_password},
            format="json",
        )
        self.assertEqual(nopw_attempt.status_code, 401)

        ok_resp = self.client.post(
            "/api/v1/admin/auth/login/",
            {"emp_id": self.admin.emp_id, "password": self.admin_password},
            format="json",
        )
        self.assertEqual(ok_resp.status_code, 200)
        self.assertIn("access", ok_resp.data)
        self.assertIn("refresh", ok_resp.data)
        self.assertEqual(ok_resp.data["employee"]["role"], "Admin")
        self.assertEqual(ok_resp.data["employee"]["emp_id"], self.admin.emp_id)

        refresh_resp = self.client.post(
            "/api/v1/auth/refresh/",
            {"refresh": ok_resp.data["refresh"]},
            format="json",
        )
        self.assertEqual(refresh_resp.status_code, 200)
        self.assertIn("access", refresh_resp.data)

        # Verify ScopedRateThrottle ('admin_login': '10/min') throttles excessive attempts
        # Already sent 4 requests to /api/v1/admin/auth/login/ in this test; send 7 more -> >=1 hit 429
        statuses = [
            self.client.post(
                "/api/v1/admin/auth/login/",
                {"emp_id": self.admin.emp_id, "password": "wrong-password"},
                format="json",
            ).status_code
            for _ in range(8)
        ]
        self.assertIn(429, statuses)

    def test_authentication_rejects_falsy_emp_claim(self):
        auth = EmployeeJWTAuthentication()
        empty_token = AccessToken()
        with self.assertRaises(AuthenticationFailed):
            auth.get_user(empty_token)

    def test_conductor_rbac_allowed_shared_and_forbidden_admin_only(self):
        cond_hdr = self._auth_header(self.conductor)

        # 6 ETM-shared /api/v1/admin/* handlers
        self.assertEqual(self.client.get("/api/v1/admin/fleet/", HTTP_AUTHORIZATION=cond_hdr).status_code, 200)
        self.assertEqual(
            self.client.get("/api/v1/admin/dispatch-options/", HTTP_AUTHORIZATION=cond_hdr).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/v1/admin/incidents/", HTTP_AUTHORIZATION=cond_hdr).status_code, 200)
        self.assertEqual(
            self.client.post(
                "/api/v1/admin/incidents/",
                {
                    "shift_id": self.shift.shift_id,
                    "severity": "SOS",
                    "message": "Conductor SOS",
                    "latitude": 20.7,
                    "longitude": 77.0,
                },
                format="json",
                HTTP_AUTHORIZATION=cond_hdr,
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.get("/api/v1/admin/fare-controls/", HTTP_AUTHORIZATION=cond_hdr).status_code,
            200,
        )

        # Conductor cannot dispatch a shift for another employee
        other_shift_resp = self.client.post(
            "/api/v1/admin/shifts/",
            {"emp_id": self.conductor_other.emp_id, "bus_id": self.bus2.bus_id, "route_id": self.route.route_id},
            format="json",
            HTTP_AUTHORIZATION=cond_hdr,
        )
        self.assertEqual(other_shift_resp.status_code, 403)

        # Conductor omitting emp_id creates shift bound to request.user.emp_id
        own_shift_resp = self.client.post(
            "/api/v1/admin/shifts/",
            {"bus_id": self.bus2.bus_id, "route_id": self.route.route_id},
            format="json",
            HTTP_AUTHORIZATION=cond_hdr,
        )
        self.assertEqual(own_shift_resp.status_code, 201)
        created_shift = Shift.objects.get(shift_id=own_shift_resp.data["shift_id"])
        self.assertEqual(created_shift.emp_id, self.conductor.emp_id)

        # Admin-only endpoints reject Conductor with 403
        admin_only_checks = (
            ("get", "/api/v1/admin/shifts/", None),
            ("post", f"/api/v1/admin/shifts/{self.shift.shift_id}/close/", None),
            ("post", f"/api/v1/admin/shifts/{self.shift.shift_id}/reassign-bus/", {"new_bus_id": self.bus2.bus_id}),
            ("get", "/api/v1/admin/revenue/", None),
            ("patch", f"/api/v1/admin/incidents/{self.incident.incident_id}/acknowledge/", None),
            ("patch", f"/api/v1/admin/incidents/{self.incident.incident_id}/resolve/", None),
            ("get", "/api/v1/admin/routes/", None),
            ("post", "/api/v1/admin/routes/create/", {}),
            ("put", f"/api/v1/admin/routes/{self.route.route_id}/", {"route_name": "Nope"}),
            ("delete", f"/api/v1/admin/routes/{self.route.route_id}/", None),
            ("get", "/api/v1/admin/stops/", None),
            ("post", "/api/v1/admin/stops/", {}),
            ("put", f"/api/v1/admin/stops/{self.stop1.stop_id}/", {"stop_name": "Nope"}),
            ("post", "/api/v1/admin/fare-controls/", {"route_id": "ALL", "discount_percentage": "5.00"}),
        )
        for method, path, payload in admin_only_checks:
            kwargs = {"HTTP_AUTHORIZATION": cond_hdr}
            if payload is not None:
                kwargs["format"] = "json"
                resp = getattr(self.client, method)(path, payload, **kwargs)
            else:
                resp = getattr(self.client, method)(path, **kwargs)
            self.assertEqual(resp.status_code, 403, f"Expected 403 for Conductor {method.upper()} {path}, got {resp.status_code}")

        # Admin JWT succeeds on Admin-only endpoints
        admin_hdr = self._auth_header(self.admin)
        self.assertEqual(self.client.get("/api/v1/admin/shifts/", HTTP_AUTHORIZATION=admin_hdr).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/admin/revenue/", HTTP_AUTHORIZATION=admin_hdr).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/admin/routes/", HTTP_AUTHORIZATION=admin_hdr).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/admin/stops/", HTTP_AUTHORIZATION=admin_hdr).status_code, 200)

    def test_create_admin_management_command(self):
        with patch.dict(os.environ, {"TRIXUL_ADMIN_EMP_ID": "admin-cli-1", "TRIXUL_ADMIN_PASSWORD": "short"}, clear=False):
            with self.assertRaises(CommandError):
                call_command("create_admin")

        with patch.dict(os.environ, {"TRIXUL_ADMIN_EMP_ID": self.conductor.emp_id, "TRIXUL_ADMIN_PASSWORD": "ValidPassword!123"}, clear=False):
            with self.assertRaises(CommandError):
                call_command("create_admin")

        with patch.dict(os.environ, {"TRIXUL_ADMIN_EMP_ID": "admin-cli-1", "TRIXUL_ADMIN_PASSWORD": "ValidPassword!123"}, clear=False):
            call_command("create_admin")
            created = Employee.objects.get(emp_id="admin-cli-1")
            self.assertEqual(created.role, "Admin")
            self.assertTrue(check_password("ValidPassword!123", created.password))

        # Idempotent password update
        with patch.dict(os.environ, {"TRIXUL_ADMIN_EMP_ID": "admin-cli-1", "TRIXUL_ADMIN_PASSWORD": "UpdatedPassword!456"}, clear=False):
            call_command("create_admin")
            created.refresh_from_db()
            self.assertTrue(check_password("UpdatedPassword!456", created.password))


class SecurityHardeningTests(APITestCase):
    def setUp(self):
        self.conductor = Employee.objects.create(
            emp_id="cond-sec-1",
            name="Sec Conductor",
            role="Conductor",
            contact="9000000010",
        )
        self.bus = Bus.objects.create(
            bus_id="bus-sec-1",
            registration_number="MH-30-SC-0001",
            capacity_total=56,
        )
        self.route = Route.objects.create(route_id="route-sec-1", route_name="Sec Corridor")
        self.stop1 = Stop.objects.create(stop_id="STP-SEC-1", stop_name="Sec One", gps_location=Point(77.0, 20.7, srid=4326))
        self.stop2 = Stop.objects.create(stop_id="STP-SEC-2", stop_name="Sec Two", gps_location=Point(77.1, 20.7, srid=4326))
        RouteStop.objects.create(route=self.route, stop=self.stop1, sequence=1, distance_km=0.0)
        RouteStop.objects.create(route=self.route, stop=self.stop2, sequence=2, distance_km=10.0)
        self.shift = Shift.objects.create(
            shift_id="shift-sec-1",
            emp=self.conductor,
            bus=self.bus,
            route=self.route,
            status="Active",
        )
        token = RefreshToken.for_user(self.conductor)
        token["user_id"] = self.conductor.emp_id
        self.auth_header = f"Bearer {token.access_token}"

    def _base_ticket_payload(self, **overrides):
        payload = {
            "shift_id": self.shift.shift_id,
            "source_stop_id": self.stop1.stop_id,
            "dest_stop_id": self.stop2.stop_id,
            "passenger_count": 1,
            "total_fare": "50.00",
            "payment_method": "CASH",
            "timestamp": timezone.now().isoformat(),
        }
        payload.update(overrides)
        return payload

    def test_ticket_issue_rejects_invalid_passenger_count_and_negative_fare(self):
        for bad_count in (0, -1):
            resp = self.client.post(
                "/api/v1/ticketing/issue/",
                self._base_ticket_payload(passenger_count=bad_count),
                format="json",
                HTTP_AUTHORIZATION=self.auth_header,
            )
            self.assertEqual(resp.status_code, 400)
            self.assertIn("passenger_count", resp.data)

        neg_fare_resp = self.client.post(
            "/api/v1/ticketing/issue/",
            self._base_ticket_payload(total_fare="-5.00"),
            format="json",
            HTTP_AUTHORIZATION=self.auth_header,
        )
        self.assertEqual(neg_fare_resp.status_code, 400)
        self.assertIn("total_fare", neg_fare_resp.data)

    def test_ticket_issue_accepts_zero_fare_concession(self):
        resp = self.client.post(
            "/api/v1/ticketing/issue/",
            self._base_ticket_payload(total_fare="0.00"),
            format="json",
            HTTP_AUTHORIZATION=self.auth_header,
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(Decimal(str(resp.data["total_fare"])), Decimal("0.00"))

    def test_batch_sync_enforces_ticket_bounds_and_allows_zero_fare(self):
        bad_resp = self.client.post(
            "/api/v1/sync/batch/",
            {
                "shift_id": self.shift.shift_id,
                "tickets": [
                    {
                        "source_stop_id": self.stop1.stop_id,
                        "dest_stop_id": self.stop2.stop_id,
                        "passenger_count": 0,
                        "total_fare": "-1.00",
                        "timestamp": timezone.now().isoformat(),
                    }
                ],
            },
            format="json",
            HTTP_AUTHORIZATION=self.auth_header,
        )
        self.assertEqual(bad_resp.status_code, 400)

        ok_resp = self.client.post(
            "/api/v1/sync/batch/",
            {
                "shift_id": self.shift.shift_id,
                "tickets": [
                    {
                        "ticket_id": "TKT-SEC-ZERO",
                        "source_stop_id": self.stop1.stop_id,
                        "dest_stop_id": self.stop2.stop_id,
                        "passenger_count": 1,
                        "total_fare": "0.00",
                        "timestamp": timezone.now().isoformat(),
                    }
                ],
            },
            format="json",
            HTTP_AUTHORIZATION=self.auth_header,
        )
        self.assertEqual(ok_resp.status_code, 201)
        self.assertEqual(ok_resp.data["synced_count"], 1)

    def _load_settings_module(self, env_overrides):
        settings_path = Path(__file__).resolve().parent / "settings.py"
        clean_env = {
            k: v for k, v in os.environ.items()
            if k not in ("SECRET_KEY", "DEBUG", "CORS_ALLOW_ALL_ORIGINS", "CORS_ALLOWED_ORIGINS", "CSRF_TRUSTED_ORIGINS")
        }
        clean_env.update(env_overrides)
        spec = importlib.util.spec_from_file_location("_trixul_settings_test", settings_path)
        module = importlib.util.module_from_spec(spec)
        with patch("dotenv.load_dotenv"), patch.dict(os.environ, clean_env, clear=True):
            spec.loader.exec_module(module)
        return module

    def test_settings_fail_closed_secret_key_and_safe_cors_defaults(self):
        for bad_key in ("", "django-insecure-change-me-test"):
            with self.assertRaises(ImproperlyConfigured):
                self._load_settings_module({"DEBUG": "False", "SECRET_KEY": bad_key})

        prod = self._load_settings_module({
            "DEBUG": "False",
            "SECRET_KEY": "a-strong-non-insecure-test-key-value",
            "CORS_ALLOWED_ORIGINS": "https://admin.example.com/ , https://app.example.com ",
        })
        self.assertFalse(prod.CORS_ALLOW_ALL_ORIGINS)
        self.assertEqual(prod.CORS_ALLOWED_ORIGINS, ["https://admin.example.com", "https://app.example.com"])

        prod_empty = self._load_settings_module({
            "DEBUG": "False",
            "SECRET_KEY": "a-strong-non-insecure-test-key-value",
        })
        self.assertEqual(prod_empty.CORS_ALLOWED_ORIGINS, [])

        dev = self._load_settings_module({"DEBUG": "True"})
        self.assertTrue(dev.SECRET_KEY.startswith("django-insecure-"))
        self.assertFalse(dev.CORS_ALLOW_ALL_ORIGINS)
        self.assertIn("http://localhost:3000", dev.CORS_ALLOWED_ORIGINS)
        self.assertIn("http://localhost:5173", dev.CORS_ALLOWED_ORIGINS)
