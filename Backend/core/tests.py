import io
import json
import urllib.error
from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.contrib.gis.geos import Point
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .eta_service import COOLDOWN_KEY, LOCK_KEY_PREFIX, RESOURCE_KEY
from .models import (
    Bus,
    BusLocation,
    Employee,
    ExternalApiUsage,
    Incident,
    Route,
    RouteSegmentTravelTime,
    RouteStop,
    Shift,
    Stop,
)


def _mock_urlopen_payload(duration_sec, distance_m=10400):
    body = json.dumps({"routes": [{"duration": duration_sec, "distance": distance_m}]}).encode("utf-8")
    cm = MagicMock()
    cm.__enter__.return_value.read.return_value = body
    cm.__exit__.return_value = False
    return cm


class Stage51EtaAndResolveTests(APITestCase):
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

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_API_KEY="TEST-KEY-123", MAPPLS_DAILY_BUDGET=100)
    @patch("core.eta_service.urllib.request.urlopen")
    def test_mappls_url_uses_lon_lat_order_and_70_pct_edge_snap(self, mock_urlopen):
        mock_urlopen.side_effect = [
            _mock_urlopen_payload(600, 10400),  # Stop 1 -> Stop 2 (10m)
            _mock_urlopen_payload(900, 10400),  # Stop 2 -> Stop 3 (15m)
        ]
        resp = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/")
        self.assertEqual(resp.status_code, 200)

        # Verify strict lon,lat order on first Mappls call
        called_req = mock_urlopen.call_args_list[0].args[0]
        self.assertIn("/driving/77.0,20.7;77.1,20.7?", called_req.full_url)

        # Bus at 70% between Stop 1 -> Stop 2 MUST keep Stop 2 first in upcoming_stops
        upcoming = resp.data["upcoming_stops"]
        self.assertEqual([u["stop_id"] for u in upcoming], ["STP-2", "STP-3", "STP-4"])
        self.assertAlmostEqual(upcoming[0]["distance_km"], 3.124, delta=0.15)
        self.assertEqual(upcoming[0]["eta_minutes"], 3)  # 30% of 600s = 180s = 3m
        # Stop 3 = 180s + 60s dwell + 900s = 1140s = 19m
        self.assertEqual(upcoming[1]["eta_minutes"], 19)
        self.assertEqual(resp.data["stop_id"], "STP-2")
        self.assertEqual(resp.data["eta_source"], "mixed")  # 2 Mappls + 1 capped kinematic
        self.assertEqual(resp.data["dwell_seconds_per_stop"], 60)
        self.assertIsNotNone(resp.data["traffic_updated_at"])

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_API_KEY="TEST-KEY-123", MAPPLS_DAILY_BUDGET=2)
    @patch("core.eta_service.urllib.request.urlopen")
    def test_daily_budget_first_row_creation_and_atomic_cutoff(self, mock_urlopen):
        ExternalApiUsage.objects.all().delete()
        mock_urlopen.return_value = _mock_urlopen_payload(600, 10400)

        # max_live_fetches=5 in direct service call so daily budget (2) is the limiting gate
        from core.eta_service import ETAService

        result = ETAService.compute_bus_eta(self.shift, allow_live_refresh=True, max_live_fetches=5)
        self.assertEqual(mock_urlopen.call_count, 2)
        usage = ExternalApiUsage.objects.get(provider="mappls", usage_date=timezone.localdate())
        self.assertEqual(usage.request_count, 2)
        self.assertEqual(result["upcoming_stops"][0]["eta_source"], "mappls_route_eta")
        self.assertEqual(result["upcoming_stops"][1]["eta_source"], "mappls_route_eta")
        self.assertEqual(result["upcoming_stops"][2]["eta_source"], "kinematic")

    @override_settings(
        MAPPLS_ETA_ENABLED=True,
        MAPPLS_API_KEY="TEST-KEY-123",
        MAPPLS_SEGMENT_CACHE_TTL_SECONDS=600,
        MAPPLS_MAX_STALE_SECONDS=21600,
    )
    @patch("core.eta_service.urllib.request.urlopen")
    def test_l1_l2_cache_hit_and_max_stale_cutoff(self, mock_urlopen):
        mock_urlopen.return_value = _mock_urlopen_payload(600, 10400)

        # 1. Cold call populates L1 + L2 for first 2 segments (max_live_fetches=2)
        r1 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 2)

        # 2. Second call hits L1 for segments 1-2 and populates remaining segment 3
        r2 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 3)

        # 3. Third call hits L1 for all 3 segments -> zero HTTP
        r2_l1 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r2_l1.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 3)

        # 4. Clear L1 -> L2 hit repopulates L1 without HTTP
        cache.clear()
        r3 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 3)

        # 4. Expire L2 within MAX_STALE_SECONDS while on cooldown -> uses stale L2
        now = timezone.now()
        RouteSegmentTravelTime.objects.filter(from_stop=self.s1, to_stop=self.s2).update(
            fetched_at=now - timedelta(seconds=300),
            expires_at=now - timedelta(seconds=10),
        )
        cache.clear()
        cache.set(COOLDOWN_KEY, "1", timeout=300)
        r4 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r4.data["upcoming_stops"][0]["eta_source"], "mappls_route_eta")

        # 5. Age L2 past MAX_STALE_SECONDS -> drops stale L2 and uses kinematic
        RouteSegmentTravelTime.objects.filter(from_stop=self.s1, to_stop=self.s2).update(
            fetched_at=now - timedelta(seconds=25000),
            expires_at=now - timedelta(seconds=24000),
        )
        cache.clear()
        cache.set(COOLDOWN_KEY, "1", timeout=300)
        r5 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(r5.data["upcoming_stops"][0]["eta_source"], "kinematic")

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_API_KEY="SUPER-SECRET-TOKEN-99999")
    @patch("core.eta_service.urllib.request.urlopen")
    def test_error_fallback_and_token_redaction_and_resource_switch(self, mock_urlopen):
        secret_url = "https://route.mappls.com/route/direction/route_eta/driving/77.0,20.7;77.1,20.7?access_token=SUPER-SECRET-TOKEN-99999"
        err_401 = urllib.error.HTTPError(secret_url, 401, "Unauthorized", {}, io.BytesIO(b""))
        mock_urlopen.side_effect = err_401

        with self.assertLogs("core.eta_service", level="WARNING") as cm:
            resp = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["eta_source"], "kinematic")
        self.assertTrue(bool(cache.get(COOLDOWN_KEY)))
        logs_joined = "\n".join(cm.output)
        self.assertNotIn("SUPER-SECRET-TOKEN-99999", logs_joined)
        self.assertNotIn("access_token=", logs_joined)

        # Reset cooldown and test 429 + TimeoutError fallback
        cache.clear()
        mock_urlopen.side_effect = urllib.error.HTTPError(secret_url, 429, "Too Many Requests", {}, io.BytesIO(b""))
        resp_429 = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(resp_429.data["eta_source"], "kinematic")

        cache.clear()
        mock_urlopen.side_effect = TimeoutError("timed out")
        resp_to = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/?stop_id=STP-2")
        self.assertEqual(resp_to.data["eta_source"], "kinematic")

        # Test route_eta 403 -> route_adv fallback & 1h resource cache
        cache.clear()
        mock_urlopen.reset_mock()
        err_403 = urllib.error.HTTPError(secret_url, 403, "Forbidden", {}, io.BytesIO(b""))
        mock_urlopen.side_effect = [
            err_403,
            _mock_urlopen_payload(600, 10400),  # route_adv succeeds for Stop 1 -> Stop 2
            _mock_urlopen_payload(900, 10400),  # next segment goes straight to route_adv
        ]
        resp_adv = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/")
        self.assertEqual(resp_adv.status_code, 200)
        self.assertEqual(cache.get(RESOURCE_KEY), "route_adv")
        self.assertEqual(resp_adv.data["upcoming_stops"][0]["eta_source"], "mappls_route_adv")
        self.assertEqual(resp_adv.data["upcoming_stops"][1]["eta_source"], "mappls_route_adv")
        self.assertEqual(mock_urlopen.call_count, 3)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_API_KEY="TEST-KEY-123")
    @patch("core.eta_service.urllib.request.urlopen")
    def test_max_live_fetches_cap_and_anti_stampede_lock(self, mock_urlopen):
        mock_urlopen.return_value = _mock_urlopen_payload(600, 10400)

        # Hold L1 anti-stampede lock for first segment -> skips Mappls on Stop 1 -> Stop 2
        cache.set(f"{LOCK_KEY_PREFIX}:STP-1:STP-2", "1", timeout=10)
        r_locked = self.client.get(f"/api/v1/public/buses/{self.bus.bus_id}/eta/")
        self.assertEqual(r_locked.status_code, 200)
        self.assertEqual(r_locked.data["upcoming_stops"][0]["eta_source"], "kinematic")
        # Segments 2->3 and 3->4 still respect max_live_fetches=2
        self.assertEqual(mock_urlopen.call_count, 2)

        # Clear cache/L2 and verify buses/live/ uses max_live_fetches=1
        RouteSegmentTravelTime.objects.all().delete()
        cache.clear()
        mock_urlopen.reset_mock()
        r_live = self.client.get(f"/api/v1/public/buses/live/?route_id={self.route.route_id}")
        self.assertEqual(r_live.status_code, 200)
        self.assertEqual(mock_urlopen.call_count, 1)

    @override_settings(MAPPLS_ETA_ENABLED=True, MAPPLS_API_KEY="TEST-KEY-123")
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
        for forbidden in ("access_token", "conductor_name", "emp_id", "total_fare"):
            self.assertNotIn(forbidden, json.dumps(resp.data))

    def test_resolve_incident_rbac_and_transitions(self):
        url = f"/api/v1/admin/incidents/{self.incident.incident_id}/resolve/"

        # Unauthenticated -> 401
        unauth = self.client.patch(url)
        self.assertEqual(unauth.status_code, 401)

        # Conductor JWT -> 403
        cond_resp = self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.conductor))
        self.assertEqual(cond_resp.status_code, 403)

        # Missing incident with Admin JWT -> 404
        missing_resp = self.client.patch(
            "/api/v1/admin/incidents/INC-DOES-NOT-EXIST/resolve/",
            HTTP_AUTHORIZATION=self._auth_header(self.admin),
        )
        self.assertEqual(missing_resp.status_code, 404)

        # OPEN -> RESOLVED with Admin JWT -> 200
        ok_resp = self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.admin))
        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.data["incident_status"], "RESOLVED")
        self.assertEqual(ok_resp.data["resolved_by"], self.admin.emp_id)
        self.assertFalse(ok_resp.data["already_resolved"])
        first_resolved_at = ok_resp.data["resolved_at"]
        self.assertIsNotNone(first_resolved_at)

        # Idempotent repeat -> 200 preserving original resolved_at
        repeat_resp = self.client.patch(url, HTTP_AUTHORIZATION=self._auth_header(self.admin))
        self.assertEqual(repeat_resp.status_code, 200)
        self.assertTrue(repeat_resp.data["already_resolved"])
        self.assertEqual(repeat_resp.data["resolved_at"], first_resolved_at)

        # ACKNOWLEDGED -> RESOLVED transition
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
