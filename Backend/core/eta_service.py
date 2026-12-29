import json
import logging
import math
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone as dt_timezone

from django.conf import settings
from django.contrib.gis.db.models.functions import Distance
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone

from .models import BusLocation, ExternalApiUsage, RouteSegmentTravelTime, RouteStop, Shift

logger = logging.getLogger(__name__)

OFF_ROUTE_THRESHOLD_KM = 2.5
STOP_ARRIVAL_THRESHOLD_KM = 0.2
MAX_STOPS_PER_CALL = 25
SEGMENT_CACHE_PREFIX = "trixul:eta:seg"
ROUTE_LOCK_PREFIX = "trixul:eta:lock:route"
COOLDOWN_KEY = "trixul:eta:mappls:cooldown"
MAPPLS_PROVIDER = "mappls_world"


def _planar_delta_km(lon_a, lat_a, lon_b, lat_b):
    """Approximate local metric (dx, dy) in km with cosine latitude scaling."""
    mid_lat_rad = math.radians((lat_a + lat_b) / 2.0)
    dx = (lon_b - lon_a) * 111.320 * math.cos(mid_lat_rad)
    dy = (lat_b - lat_a) * 110.574
    return dx, dy


def _planar_dist_km(point_a, point_b):
    if not point_a or not point_b:
        return 0.0
    dx, dy = _planar_delta_km(point_a.x, point_a.y, point_b.x, point_b.y)
    return math.hypot(dx, dy)


class ETAService:
    """
    Unified ETA engine combining directed route-edge GPS snapping,
    L1/L2 multi-waypoint segment-cached Mappls World traffic-modelled routing,
    bus speed calibration, deterministic stop dwell, atomic UTC daily budget,
    and kinematic fallback.
    """

    STALE_THRESHOLD_SECONDS = 180

    @staticmethod
    def _effective_speed(speed_kmh):
        fallback = float(getattr(settings, "ETA_FALLBACK_SPEED_KMH", 35.0))
        return float(speed_kmh) if speed_kmh and float(speed_kmh) > 5.0 else fallback

    @staticmethod
    def _kinematic_seconds(distance_km, eff_speed_kmh):
        if distance_km <= 0.0:
            return 0
        return max(0, int(round((distance_km / eff_speed_kmh) * 3600.0)))

    @classmethod
    def _snap_to_route(cls, ordered_stops, bus_point):
        """
        Snap bus_point onto consecutive directed route edges (RouteStop[i], RouteStop[i+1]).
        Prefers in-range edges (0 <= t_raw <= 1) within OFF_ROUTE_THRESHOLD_KM so a bus
        mid-segment never prematurely jumps past its upcoming stop.
        """
        if not ordered_stops:
            return {
                "current_rs": None,
                "next_rs": None,
                "next_index": None,
                "remaining_km": 0.0,
                "remaining_ratio": 1.0,
                "off_route": True,
            }

        valid_stops = [rs for rs in ordered_stops if rs.stop and rs.stop.gps_location]
        if len(valid_stops) < 2:
            rs0 = ordered_stops[0]
            dist_km = _planar_dist_km(bus_point, rs0.stop.gps_location) if rs0.stop.gps_location else 0.0
            return {
                "current_rs": rs0,
                "next_rs": None,
                "next_index": None,
                "remaining_km": round(dist_km, 3),
                "remaining_ratio": 1.0,
                "off_route": dist_km > OFF_ROUTE_THRESHOLD_KM,
            }

        best_in_range = None
        best_clamped = None
        bx, by = bus_point.x, bus_point.y

        for idx in range(len(ordered_stops) - 1):
            rs_a = ordered_stops[idx]
            rs_b = ordered_stops[idx + 1]
            pt_a = rs_a.stop.gps_location
            pt_b = rs_b.stop.gps_location
            if not pt_a or not pt_b:
                continue

            vx, vy = _planar_delta_km(pt_a.x, pt_a.y, pt_b.x, pt_b.y)
            len_sq = vx * vx + vy * vy
            if len_sq <= 1e-12:
                continue

            px, py = _planar_delta_km(pt_a.x, pt_a.y, bx, by)
            t_raw = (px * vx + py * vy) / len_sq
            t_clamped = min(1.0, max(0.0, t_raw))
            perp_km = math.hypot(px - t_clamped * vx, py - t_clamped * vy)

            candidate = (perp_km, idx, t_raw, t_clamped, math.sqrt(len_sq))
            if best_clamped is None or perp_km < best_clamped[0]:
                best_clamped = candidate
            if 0.0 <= t_raw <= 1.0:
                if best_in_range is None or perp_km < best_in_range[0]:
                    best_in_range = candidate

        chosen = None
        if best_in_range and best_in_range[0] <= OFF_ROUTE_THRESHOLD_KM:
            chosen = best_in_range
        elif best_clamped and best_clamped[0] <= OFF_ROUTE_THRESHOLD_KM:
            chosen = best_clamped

        if chosen is not None:
            _, idx, t_raw, t_clamped, edge_len_km = chosen
            rs_a = ordered_stops[idx]
            rs_b = ordered_stops[idx + 1]
            dist_to_a = _planar_dist_km(bus_point, rs_a.stop.gps_location)
            dist_to_b = _planar_dist_km(bus_point, rs_b.stop.gps_location)

            if dist_to_b < STOP_ARRIVAL_THRESHOLD_KM or (idx == len(ordered_stops) - 2 and t_raw >= 1.0):
                if idx + 1 >= len(ordered_stops) - 1:
                    return {
                        "current_rs": rs_b,
                        "next_rs": None,
                        "next_index": None,
                        "remaining_km": round(dist_to_b, 3),
                        "remaining_ratio": 0.0,
                        "off_route": False,
                    }
                rs_c = ordered_stops[idx + 2]
                dist_to_c = _planar_dist_km(bus_point, rs_c.stop.gps_location)
                return {
                    "current_rs": rs_b,
                    "next_rs": rs_c,
                    "next_index": idx + 2,
                    "remaining_km": round(dist_to_c, 3),
                    "remaining_ratio": 1.0,
                    "off_route": False,
                }

            if idx == 0 and t_raw < 0.0 and dist_to_a >= STOP_ARRIVAL_THRESHOLD_KM:
                return {
                    "current_rs": rs_a,
                    "next_rs": rs_a,
                    "next_index": 0,
                    "remaining_km": round(dist_to_a, 3),
                    "remaining_ratio": 1.0,
                    "off_route": True,
                }

            remaining_ratio = min(1.0, max(0.0, 1.0 - t_clamped))
            remaining_km = max(0.0, edge_len_km * remaining_ratio)
            return {
                "current_rs": rs_a,
                "next_rs": rs_b,
                "next_index": idx + 1,
                "remaining_km": round(remaining_km, 3),
                "remaining_ratio": remaining_ratio,
                "off_route": False,
            }

        closest_rs = (
            RouteStop.objects.filter(route=ordered_stops[0].route)
            .select_related("stop")
            .annotate(dist=Distance("stop__gps_location", bus_point))
            .order_by("dist", "sequence")
            .first()
        )
        if not closest_rs:
            closest_rs = min(
                valid_stops,
                key=lambda rs: _planar_dist_km(bus_point, rs.stop.gps_location),
            )
            closest_idx = ordered_stops.index(closest_rs)
        else:
            closest_idx = next(
                (i for i, rs in enumerate(ordered_stops) if rs.stop_id == closest_rs.stop_id),
                0,
            )
            closest_rs = ordered_stops[closest_idx]

        next_idx = closest_idx + 1 if closest_idx + 1 < len(ordered_stops) else None
        next_rs = ordered_stops[next_idx] if next_idx is not None else None
        target_pt = next_rs.stop.gps_location if next_rs else closest_rs.stop.gps_location
        remaining_km = _planar_dist_km(bus_point, target_pt) if target_pt else 0.0
        return {
            "current_rs": closest_rs,
            "next_rs": next_rs,
            "next_index": next_idx,
            "remaining_km": round(remaining_km, 3),
            "remaining_ratio": 1.0,
            "off_route": True,
        }

    @staticmethod
    def _consume_daily_budget():
        """
        Race-safe daily request counter aligned to UTC date (matches Mappls World UTC reset).
        Increments BEFORE the outbound HTTP chunk call so timeouts/retries cannot bypass budget.
        """
        budget = int(getattr(settings, "MAPPLS_DAILY_BUDGET", 1000))
        if budget <= 0:
            return False

        usage_date = timezone.now().date()
        try:
            with transaction.atomic():
                ExternalApiUsage.objects.get_or_create(
                    provider=MAPPLS_PROVIDER,
                    usage_date=usage_date,
                    defaults={"request_count": 0},
                )
        except IntegrityError:
            pass

        updated = ExternalApiUsage.objects.filter(
            provider=MAPPLS_PROVIDER,
            usage_date=usage_date,
            request_count__lt=budget,
        ).update(request_count=F("request_count") + 1)
        return updated == 1

    @staticmethod
    def _build_overlapping_chunks(ordered_stops):
        """Split ordered stops with GPS coordinates into overlapping windows of <= 25 stops."""
        valid = [rs for rs in ordered_stops if rs.stop and rs.stop.gps_location]
        if len(valid) < 2:
            return []
        chunks = []
        start = 0
        while start < len(valid) - 1:
            end = min(start + MAX_STOPS_PER_CALL, len(valid))
            chunks.append(valid[start:end])
            if end == len(valid):
                break
            start = end - 1
        return chunks

    @staticmethod
    def _call_mappls_world_chunk(stops_chunk):
        """
        Call POST {MAPPLS_WORLD_BASE_URL}/routes with X-Mappls-Key header and flat {lat, lng}.
        Never logs keys, headers, bodies, or raw exception strings.
        """
        api_key = (getattr(settings, "MAPPLS_WORLD_API_KEY", "") or "").strip()
        if not api_key:
            return None

        base_url = (getattr(settings, "MAPPLS_WORLD_BASE_URL", "https://api.mappls.world/v1") or "").rstrip("/")
        profile = (getattr(settings, "MAPPLS_WORLD_PROFILE", "car") or "car").strip()
        timeout_sec = float(getattr(settings, "MAPPLS_TIMEOUT_SECONDS", 2.5))

        # Confirm UTC RFC 3339 seconds departAt acceptance on first live smoke call.
        depart_at = datetime.now(dt_timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        body = {
            "origin": {
                "lat": stops_chunk[0].stop.gps_location.y,
                "lng": stops_chunk[0].stop.gps_location.x,
            },
            "destination": {
                "lat": stops_chunk[-1].stop.gps_location.y,
                "lng": stops_chunk[-1].stop.gps_location.x,
            },
            "profile": profile,
            "alternatives": 0,
            "departAt": depart_at,
        }
        if len(stops_chunk) > 2:
            body["waypoints"] = [
                {"lat": rs.stop.gps_location.y, "lng": rs.stop.gps_location.x}
                for rs in stops_chunk[1:-1]
            ]

        req = urllib.request.Request(
            f"{base_url}/routes",
            data=json.dumps(body).encode("utf-8"),
            method="POST",
            headers={
                "X-Mappls-Key": api_key,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )

        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                raw_rem = resp.headers.get("X-RateLimit-Remaining") if getattr(resp, "headers", None) else None
                if raw_rem is not None:
                    try:
                        remaining = int(str(raw_rem).strip())
                        min_quota = int(getattr(settings, "MAPPLS_MIN_REMAINING_QUOTA", 5))
                        if remaining < min_quota:
                            logger.warning(
                                "Mappls World per-minute quota low provider=%s remaining=%s threshold=%s",
                                MAPPLS_PROVIDER,
                                remaining,
                                min_quota,
                            )
                            cache.set(COOLDOWN_KEY, "1", timeout=60)
                    except (TypeError, ValueError):
                        pass
                payload = json.loads(resp.read().decode("utf-8"))
            route0 = payload["routes"][0]
            legs = route0.get("legs") or []
            if len(legs) != len(stops_chunk) - 1:
                logger.warning(
                    "Mappls World leg mismatch provider=%s expected=%s got=%s",
                    MAPPLS_PROVIDER,
                    len(stops_chunk) - 1,
                    len(legs),
                )
                return None
            return route0, profile
        except urllib.error.HTTPError as exc:
            status_code = getattr(exc, "code", None)
            logger.warning(
                "Mappls World HTTP failure provider=%s status=%s exc=%s",
                MAPPLS_PROVIDER,
                status_code,
                type(exc).__name__,
            )
            cache.set(COOLDOWN_KEY, "1", timeout=300)
            return None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            logger.warning(
                "Mappls World request failure provider=%s exc=%s",
                MAPPLS_PROVIDER,
                type(exc).__name__,
            )
            cache.set(COOLDOWN_KEY, "1", timeout=300)
            return None

    @classmethod
    def _refresh_route_chunk(cls, route_id, ordered_stops, from_stop_id, now):
        """
        Refresh the overlapping <=25-stop chunk containing from_stop_id under a route-level L1 lock,
        writing all returned legs into L1 and L2 (RouteSegmentTravelTime).
        """
        chunks = cls._build_overlapping_chunks(ordered_stops)
        if not chunks:
            return False

        target_chunk = None
        for chunk in chunks:
            if any(rs.stop.stop_id == from_stop_id for rs in chunk[:-1]):
                target_chunk = chunk
                break
        if target_chunk is None:
            target_chunk = chunks[0]

        lock_key = f"{ROUTE_LOCK_PREFIX}:{route_id}"
        if not cache.add(lock_key, "1", timeout=10):
            return False

        try:
            if not cls._consume_daily_budget():
                return False

            fetched = cls._call_mappls_world_chunk(target_chunk)
            if fetched is None:
                return False

            route0, profile = fetched
            route_duration_s = float(route0.get("durationS") or 0)
            raw_route_typical = route0.get("durationTypicalS")
            route_congestion_ratio = (
                round(route_duration_s / float(raw_route_typical), 3)
                if (raw_route_typical is not None and float(raw_route_typical) > 0 and route_duration_s > 0)
                else None
            )
            traffic_basis = route0.get("trafficBasis") or (
                "estimated" if route0.get("trafficEstimated") is True else "unknown"
            )
            source = f"mappls_world_{profile}"
            ttl = max(1, int(getattr(settings, "MAPPLS_SEGMENT_CACHE_TTL_SECONDS", 900)))
            expires_at = now + timedelta(seconds=ttl)

            for leg_idx, leg in enumerate(route0["legs"]):
                seg_from = target_chunk[leg_idx].stop
                seg_to = target_chunk[leg_idx + 1].stop
                duration_sec = max(0, int(round(float(leg["durationS"]))))
                raw_leg_typical = leg.get("durationTypicalS")
                # Never fabricate per-leg typical durations by scaling route totals.
                typical_sec = (
                    max(0, int(round(float(raw_leg_typical))))
                    if raw_leg_typical is not None
                    else None
                )
                dist_m = leg.get("distanceM")
                dist_km = (
                    round(float(dist_m) / 1000.0, 3)
                    if dist_m is not None
                    else round(_planar_dist_km(seg_from.gps_location, seg_to.gps_location), 3)
                )

                # Short-lived operational cache only (ToS: never feed into ML training).
                RouteSegmentTravelTime.objects.update_or_create(
                    from_stop=seg_from,
                    to_stop=seg_to,
                    defaults={
                        "duration_seconds": duration_sec,
                        "typical_duration_seconds": typical_sec,
                        "traffic_basis": traffic_basis,
                        "route_congestion_ratio": route_congestion_ratio,
                        "distance_km": dist_km,
                        "source": source,
                        "fetched_at": now,
                        "expires_at": expires_at,
                    },
                )
                seg_key = f"{SEGMENT_CACHE_PREFIX}:{seg_from.stop_id}:{seg_to.stop_id}"
                cache.set(
                    seg_key,
                    {
                        "duration_seconds": duration_sec,
                        "typical_duration_seconds": typical_sec,
                        "traffic_basis": traffic_basis,
                        "route_congestion_ratio": route_congestion_ratio,
                        "distance_km": dist_km,
                        "source": source,
                        "fetched_at": now,
                        "expires_at_ts": expires_at.timestamp(),
                    },
                    timeout=ttl,
                )
            return True
        finally:
            cache.delete(lock_key)

    @classmethod
    def _get_segment_travel_time(
        cls,
        route_id,
        ordered_stops,
        from_stop,
        to_stop,
        seg_km_hint,
        eff_speed_kmh,
        allow_live_refresh,
        max_live_fetches,
        fetch_state,
    ):
        """
        Resolve segment travel time via L1 cache -> L2 DB cache -> lazy Mappls World route-chunk refresh
        with route-level anti-stampede lock, max-stale cap, and kinematic fallback.
        """
        now = timezone.now()
        fallback_dist_km = (
            seg_km_hint
            if seg_km_hint > 0.0
            else _planar_dist_km(from_stop.gps_location, to_stop.gps_location)
        )
        kinematic_sec = cls._kinematic_seconds(fallback_dist_km, eff_speed_kmh)

        seg_key = f"{SEGMENT_CACHE_PREFIX}:{from_stop.stop_id}:{to_stop.stop_id}"
        l1_hit = cache.get(seg_key)
        if l1_hit and l1_hit.get("expires_at_ts", 0) > now.timestamp():
            return {
                "duration_seconds": l1_hit["duration_seconds"],
                "typical_duration_seconds": l1_hit.get("typical_duration_seconds"),
                "traffic_basis": l1_hit.get("traffic_basis"),
                "route_congestion_ratio": l1_hit.get("route_congestion_ratio"),
                "distance_km": l1_hit["distance_km"],
                "source": l1_hit["source"],
                "fetched_at": l1_hit["fetched_at"],
            }

        l2_row = RouteSegmentTravelTime.objects.filter(from_stop=from_stop, to_stop=to_stop).first()
        if l2_row and l2_row.expires_at > now:
            rem_ttl = max(1, int((l2_row.expires_at - now).total_seconds()))
            entry = {
                "duration_seconds": l2_row.duration_seconds,
                "typical_duration_seconds": l2_row.typical_duration_seconds,
                "traffic_basis": l2_row.traffic_basis,
                "route_congestion_ratio": l2_row.route_congestion_ratio,
                "distance_km": l2_row.distance_km,
                "source": l2_row.source,
                "fetched_at": l2_row.fetched_at,
                "expires_at_ts": l2_row.expires_at.timestamp(),
            }
            cache.set(seg_key, entry, timeout=rem_ttl)
            return entry

        max_stale_sec = int(getattr(settings, "MAPPLS_MAX_STALE_SECONDS", 21600))
        stale_row = None
        if l2_row and (now - l2_row.fetched_at).total_seconds() <= max_stale_sec:
            stale_row = l2_row

        can_refresh = (
            allow_live_refresh
            and fetch_state["used"] < max_live_fetches
            and bool(getattr(settings, "MAPPLS_ETA_ENABLED", False))
            and bool((getattr(settings, "MAPPLS_WORLD_API_KEY", "") or "").strip())
            and from_stop.gps_location is not None
            and to_stop.gps_location is not None
            and not cache.get(COOLDOWN_KEY)
        )

        if can_refresh:
            fetch_state["used"] += 1
            if cls._refresh_route_chunk(route_id, ordered_stops, from_stop.stop_id, now):
                refreshed = cache.get(seg_key)
                if refreshed:
                    return refreshed

        if stale_row is not None:
            return {
                "duration_seconds": stale_row.duration_seconds,
                "typical_duration_seconds": stale_row.typical_duration_seconds,
                "traffic_basis": stale_row.traffic_basis,
                "route_congestion_ratio": stale_row.route_congestion_ratio,
                "distance_km": stale_row.distance_km,
                "source": stale_row.source,
                "fetched_at": stale_row.fetched_at,
            }

        return {
            "duration_seconds": kinematic_sec,
            "typical_duration_seconds": None,
            "traffic_basis": None,
            "route_congestion_ratio": None,
            "distance_km": round(fallback_dist_km, 3),
            "source": "kinematic",
            "fetched_at": None,
        }

    @staticmethod
    def _combine_sources(sources):
        non_empty = {s for s in sources if s}
        if not non_empty:
            return "kinematic"
        if len(non_empty) == 1:
            return next(iter(non_empty))
        return "mixed"

    @staticmethod
    def _calibrate_segment_seconds(seg_info, bus_factor):
        raw_sec = seg_info["duration_seconds"]
        if str(seg_info["source"]).startswith("mappls_world"):
            return int(round(raw_sec * bus_factor))
        return raw_sec

    @staticmethod
    def _derive_congestion(seg_records):
        mappls_segs = [s for s in seg_records if str(s["source"]).startswith("mappls_world")]
        if not mappls_segs:
            return None, None, None

        basis = next((s.get("traffic_basis") for s in mappls_segs if s.get("traffic_basis")), "unknown")

        leg_typs = [s for s in mappls_segs if s.get("typical_duration_seconds") and s["typical_duration_seconds"] > 0]
        if len(leg_typs) == len(mappls_segs):
            raw_sum = sum(s["duration_seconds"] for s in leg_typs)
            typ_sum = sum(s["typical_duration_seconds"] for s in leg_typs)
            ratio = round(raw_sum / typ_sum, 3) if typ_sum > 0 else None
            return ratio, ("leg" if ratio is not None else None), basis

        route_ratio = next(
            (s["route_congestion_ratio"] for s in mappls_segs if s.get("route_congestion_ratio") is not None),
            None,
        )
        if route_ratio is not None:
            return round(float(route_ratio), 3), "route", basis

        return None, None, basis

    @classmethod
    def compute_bus_eta(
        cls,
        shift_or_bus,
        target_stop_id=None,
        allow_live_refresh=True,
        max_live_fetches=2,
        ordered_stops=None,
        bus_point=None,
        speed_kmh=None,
        last_updated_at=None,
        is_stale=None,
        only_next_stop=False,
    ):
        """
        Compute unified bus ETA payload across heartbeat, live bus list, and public ETA endpoints.
        """
        if isinstance(shift_or_bus, Shift):
            shift = shift_or_bus
        else:
            shift = (
                Shift.objects.filter(bus=shift_or_bus, status="Active")
                .select_related("bus", "route")
                .first()
            )
            if shift is None:
                return None

        stops = (
            ordered_stops
            if ordered_stops is not None
            else list(
                RouteStop.objects.filter(route=shift.route)
                .select_related("stop")
                .order_by("sequence")
            )
        )

        now = timezone.now()
        if bus_point is None:
            latest_loc = BusLocation.objects.filter(shift=shift).order_by("-timestamp").first()
            if latest_loc and latest_loc.current_location:
                bus_point = latest_loc.current_location
                speed_kmh = float(latest_loc.speed or 0.0)
                last_updated_at = latest_loc.timestamp
                is_stale = (now - latest_loc.timestamp) > timedelta(seconds=cls.STALE_THRESHOLD_SECONDS)
            elif stops and stops[0].stop.gps_location:
                bus_point = stops[0].stop.gps_location
                speed_kmh = 0.0
                last_updated_at = now
                is_stale = True
            else:
                return None
        else:
            speed_kmh = float(speed_kmh or 0.0)
            last_updated_at = last_updated_at or now
            if is_stale is None:
                is_stale = (now - last_updated_at) > timedelta(seconds=cls.STALE_THRESHOLD_SECONDS)

        eff_speed = cls._effective_speed(speed_kmh)
        dwell_seconds = int(getattr(settings, "ETA_BASE_DWELL_SECONDS", 60))
        bus_factor = float(getattr(settings, "ETA_BUS_SPEED_FACTOR", 1.15))

        if not stops:
            return {
                "shift": shift,
                "bus_point": bus_point,
                "current_rs": None,
                "next_rs": None,
                "current_stop_name": "In Transit",
                "next_stop_name": "Route End",
                "stop_id": None,
                "distance_km": None,
                "eta_minutes": None,
                "speed_kmh": speed_kmh,
                "last_updated_at": last_updated_at,
                "is_stale": is_stale,
                "data_source": "live",
                "passed": False,
                "eta_source": "kinematic",
                "traffic_updated_at": None,
                "dwell_seconds_per_stop": dwell_seconds,
                "congestion_ratio": None,
                "congestion_scope": None,
                "traffic_basis": None,
                "attribution": None,
                "upcoming_stops": [],
            }

        snap = cls._snap_to_route(stops, bus_point)
        current_rs = snap["current_rs"]
        next_rs = snap["next_rs"]
        next_idx = snap["next_index"]
        fetch_state = {"used": 0}

        upcoming_stops = []
        used_sources = []
        used_segments = []
        traffic_timestamps = []

        if next_rs is not None and next_idx is not None:
            if snap["off_route"] or current_rs.stop_id == next_rs.stop_id:
                first_dist_km = snap["remaining_km"]
                first_sec = (
                    0
                    if first_dist_km < STOP_ARRIVAL_THRESHOLD_KM
                    else cls._kinematic_seconds(first_dist_km, eff_speed)
                )
                first_src = "kinematic"
            else:
                seg_km = max(abs(next_rs.distance_km - current_rs.distance_km), 0.1)
                seg_info = cls._get_segment_travel_time(
                    shift.route.route_id,
                    stops,
                    current_rs.stop,
                    next_rs.stop,
                    seg_km,
                    eff_speed,
                    allow_live_refresh,
                    max_live_fetches,
                    fetch_state,
                )
                used_segments.append(seg_info)
                bus_seg_sec = cls._calibrate_segment_seconds(seg_info, bus_factor)
                first_dist_km = snap["remaining_km"]
                first_sec = (
                    0
                    if first_dist_km < STOP_ARRIVAL_THRESHOLD_KM
                    else int(round(bus_seg_sec * snap["remaining_ratio"]))
                )
                first_src = seg_info["source"]
                if seg_info["fetched_at"]:
                    traffic_timestamps.append(seg_info["fetched_at"])

            first_eta_min = 0 if first_dist_km < STOP_ARRIVAL_THRESHOLD_KM else math.ceil(first_sec / 60.0)
            used_sources.append(first_src)
            upcoming_stops.append({
                "stop_id": next_rs.stop.stop_id,
                "stop_name": next_rs.stop.stop_name,
                "stop_sequence": next_rs.sequence,
                "distance_km": round(first_dist_km, 3),
                "eta_minutes": first_eta_min,
                "estimated_arrival_iso": (now + timedelta(seconds=first_sec)).isoformat(),
                "eta_source": first_src,
            })

            if not only_next_stop:
                cum_sec = first_sec
                cum_dist_km = first_dist_km
                for idx in range(next_idx + 1, len(stops)):
                    prev_rs = stops[idx - 1]
                    curr_target_rs = stops[idx]
                    seg_km = max(abs(curr_target_rs.distance_km - prev_rs.distance_km), 0.1)
                    seg_info = cls._get_segment_travel_time(
                        shift.route.route_id,
                        stops,
                        prev_rs.stop,
                        curr_target_rs.stop,
                        seg_km,
                        eff_speed,
                        allow_live_refresh,
                        max_live_fetches,
                        fetch_state,
                    )
                    used_segments.append(seg_info)
                    bus_seg_sec = cls._calibrate_segment_seconds(seg_info, bus_factor)
                    cum_sec += dwell_seconds + bus_seg_sec
                    cum_dist_km += seg_info["distance_km"]
                    used_sources.append(seg_info["source"])
                    if seg_info["fetched_at"]:
                        traffic_timestamps.append(seg_info["fetched_at"])

                    upcoming_stops.append({
                        "stop_id": curr_target_rs.stop.stop_id,
                        "stop_name": curr_target_rs.stop.stop_name,
                        "stop_sequence": curr_target_rs.sequence,
                        "distance_km": round(cum_dist_km, 3),
                        "eta_minutes": math.ceil(cum_sec / 60.0) if cum_sec > 0 else 0,
                        "estimated_arrival_iso": (now + timedelta(seconds=cum_sec)).isoformat(),
                        "eta_source": seg_info["source"],
                    })

        passed = False
        if target_stop_id is not None:
            target_entry = next((u for u in upcoming_stops if u["stop_id"] == target_stop_id), None)
            if target_entry:
                top_stop_id = target_entry["stop_id"]
                top_dist_km = target_entry["distance_km"]
                top_eta_minutes = target_entry["eta_minutes"]
                top_source = target_entry["eta_source"]
            else:
                at_current_stop = (
                    current_rs is not None
                    and current_rs.stop.stop_id == target_stop_id
                    and current_rs.stop.gps_location is not None
                    and _planar_dist_km(bus_point, current_rs.stop.gps_location) < STOP_ARRIVAL_THRESHOLD_KM
                )
                passed = not at_current_stop
                top_stop_id = target_stop_id
                top_dist_km = 0.0
                top_eta_minutes = 0
                top_source = "kinematic"
        elif upcoming_stops:
            first_up = upcoming_stops[0]
            top_stop_id = first_up["stop_id"]
            top_dist_km = first_up["distance_km"]
            top_eta_minutes = first_up["eta_minutes"]
            top_source = cls._combine_sources(used_sources)
        else:
            top_stop_id = current_rs.stop.stop_id if current_rs else None
            top_dist_km = 0.0
            top_eta_minutes = 0 if current_rs else None
            top_source = "kinematic"

        traffic_updated_at = max(traffic_timestamps) if traffic_timestamps else None
        overall_source = cls._combine_sources(used_sources) if upcoming_stops else top_source
        congestion_ratio, congestion_scope, traffic_basis = cls._derive_congestion(used_segments)
        attribution = "ETA powered by Mappls" if str(overall_source).startswith("mappls_world") else None

        return {
            "shift": shift,
            "bus_point": bus_point,
            "current_rs": current_rs,
            "next_rs": next_rs,
            "current_stop_name": current_rs.stop.stop_name if current_rs else "In Transit",
            "next_stop_name": next_rs.stop.stop_name if next_rs else (current_rs.stop.stop_name if current_rs else "Route End"),
            "bus_id": shift.bus.bus_id,
            "stop_id": top_stop_id,
            "distance_km": top_dist_km,
            "eta_minutes": top_eta_minutes,
            "speed_kmh": speed_kmh,
            "last_updated_at": last_updated_at,
            "is_stale": is_stale,
            "data_source": "live",
            "passed": passed,
            "eta_source": overall_source,
            "traffic_updated_at": traffic_updated_at,
            "dwell_seconds_per_stop": dwell_seconds,
            "congestion_ratio": congestion_ratio,
            "congestion_scope": congestion_scope,
            "traffic_basis": traffic_basis,
            "attribution": attribution,
            "upcoming_stops": upcoming_stops,
        }
