import hashlib
import hmac
import logging
import math
import secrets
import time
import uuid
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from django.conf import settings
from django.contrib.gis.geos import Point
from django.contrib.gis.db.models.functions import Distance
from django.core.cache import cache
from django.db.models import Sum, Count, Q
from django.utils import timezone
from .eta_service import ETAService
from .models import Route, RouteStop, FareRule, Stop, Shift, BusLocation, Ticket, Incident, Employee, Bus

logger = logging.getLogger(__name__)


def _compute_fare_matrix(route_stops, fare_rule):
    """Shared fare matrix calculation reused by ETM route init and Swaym Yatri public APIs."""
    if fare_rule:
        base_fare = fare_rule.base_fare
        per_km_rate = fare_rule.per_km_rate
        discount_pct = float(getattr(fare_rule, 'discount_percentage', 0) or 0)
    else:
        base_fare = Decimal('10.00')
        per_km_rate = Decimal('1.50')
        discount_pct = 0.0

    discount_multiplier = Decimal(str(1.0 - (discount_pct / 100.0))) if discount_pct > 0 else Decimal('1.00')
    entries = []
    n = len(route_stops)
    for i in range(n):
        for j in range(i + 1, n):
            rs_from = route_stops[i]
            rs_to = route_stops[j]
            distance_diff = abs(Decimal(str(rs_to.distance_km)) - Decimal(str(rs_from.distance_km)))
            fare = ((base_fare + distance_diff * per_km_rate) * discount_multiplier).quantize(
                Decimal('0.01'), rounding=ROUND_HALF_UP
            )
            entries.append({
                "from": rs_from.stop.stop_name,
                "to": rs_to.stop.stop_name,
                "from_stop_id": rs_from.stop.stop_id,
                "to_stop_id": rs_to.stop.stop_id,
                "fare": fare,
            })
    return entries, base_fare, per_km_rate, discount_pct


def _closest_route_stop(route, point):
    """Shared PostGIS nearest-stop lookup on a route."""
    route_stops = list(
        RouteStop.objects.filter(route=route)
        .select_related('stop')
        .annotate(dist=Distance('stop__gps_location', point))
        .order_by('sequence')
    )
    closest_rs = min(route_stops, key=lambda rs: rs.dist.m) if route_stops else None
    return route_stops, closest_rs


def _crowdedness_summary(passenger_count, capacity_total):
    """Maps live passenger count against 45 seated / 56 total capacity limits."""
    capacity = capacity_total or 56
    if passenger_count >= capacity:
        return "red", "Bus Full"
    if passenger_count >= 45:
        return "yellow", "Standing Only"
    return "green", "Seats Available"


def _crowd_status_tier(passenger_count, capacity_total=56):
    """Maps passenger count to 4-tier Crowd-Sense status against 56-seat limit."""
    capacity = capacity_total or 56
    if passenger_count > capacity:
        return "OVERLOAD"
    if passenger_count >= 46:
        return "FULL"
    if passenger_count >= 36:
        return "MODERATE"
    return "LOW"

class RouteService:
    @staticmethod
    def get_route_initialization_data(route_id):
        try:
            route = Route.objects.get(route_id=route_id)
        except Route.DoesNotExist:
            return None

        # Fetch active shift and bus details assigned to this route
        active_shift = Shift.objects.filter(route=route, status='Active').select_related('bus', 'emp').first()
        if active_shift:
            bus_info = {
                "bus_id": active_shift.bus.bus_id,
                "bus_number": active_shift.bus.registration_number,
                "capacity_total": active_shift.bus.capacity_total,
                "shift_id": active_shift.shift_id,
                "conductor_id": active_shift.emp.emp_id,
                "conductor_name": active_shift.emp.name,
                "has_active_shift": True,
            }
        else:
            bus_info = {
                "bus_id": None,
                "bus_number": None,
                "capacity_total": 56,
                "shift_id": None,
                "conductor_id": None,
                "conductor_name": None,
                "has_active_shift": False,
            }

        # Real-time shift live statistics
        shift_stats = {
            "passengers_count": 0,
            "tickets_count": 0,
            "total_revenue": 0.0,
            "cash_revenue": 0.0,
            "upi_revenue": 0.0,
        }
        if active_shift:
            st = Ticket.objects.filter(shift=active_shift).aggregate(
                pax=Sum('passenger_count'),
                rev=Sum('total_fare'),
                cnt=Count('ticket_id')
            )
            cash_agg = Ticket.objects.filter(shift=active_shift, payment_method='CASH').aggregate(rev=Sum('total_fare'))
            upi_agg = Ticket.objects.filter(shift=active_shift, payment_method='UPI').aggregate(rev=Sum('total_fare'))
            shift_stats["passengers_count"] = st['pax'] or 0
            shift_stats["tickets_count"] = st['cnt'] or 0
            shift_stats["total_revenue"] = float(st['rev'] or 0)
            shift_stats["cash_revenue"] = float(cash_agg['rev'] or 0)
            shift_stats["upi_revenue"] = float(upi_agg['rev'] or 0)

        # Get stops ordered by sequence
        route_stops = RouteStop.objects.filter(route=route).select_related('stop').order_by('sequence')
        
        stops_data = []
        for rs in route_stops:
            stop = rs.stop
            stops_data.append({
                "stop_id": stop.stop_id,
                "index": rs.sequence,
                "name": stop.stop_name,
                "latitude": stop.gps_location.y if stop.gps_location else None,
                "longitude": stop.gps_location.x if stop.gps_location else None
            })

        # Calculate fares between all pairs of stops based on FareRule
        fare_rule = FareRule.objects.filter(route=route).first()
        fare_entries, _, _, discount_pct = _compute_fare_matrix(route_stops, fare_rule)
        fares_data = [
            {
                "from": e["from"],
                "to": e["to"],
                "from_stop_id": e["from_stop_id"],
                "to_stop_id": e["to_stop_id"],
                "price": float(e["fare"]),
            }
            for e in fare_entries
        ]

        # Government / Admin active schemes
        active_yojnas = {
            "mahilaSanman": True,   # 50% discount for female passengers (Government scheme)
            "seniorCitizen": True,  # Senior citizen concession (75+ free)
            "childConcession": True # 50% half ticket for children (5-12 years)
        }

        return {
            "route_id": route.route_id,
            "route_name": route.route_name,
            "busNumber": bus_info["bus_number"],
            "busId": bus_info["bus_id"],
            "capacity_total": bus_info["capacity_total"],
            "shiftId": bus_info["shift_id"],
            "conductorName": bus_info["conductor_name"],
            "conductorId": bus_info["conductor_id"],
            "hasActiveShift": bus_info["has_active_shift"],
            "shiftStats": shift_stats,
            "discountPercentage": discount_pct,
            "stops": stops_data,
            "fares": fares_data,
            "activeYojnas": active_yojnas
        }

class TelemetryService:
    @staticmethod
    def process_heartbeat(data):
        shift_id = data.get('shift_id')
        latitude = data['latitude']
        longitude = data['longitude']
        speed = float(data.get('speed', 0.0))
        timestamp = data['timestamp']

        # Look up requested shift or fall back to any active shift
        shift = Shift.objects.filter(shift_id=shift_id).first()
        if not shift:
            shift = Shift.objects.filter(status='Active').first()
        if not shift:
            # Auto-provision active shift so heartbeat telemetry is tracked in PostgreSQL
            route = Route.objects.first()
            bus = Bus.objects.first()
            emp = Employee.objects.filter(role='Conductor').first() or Employee.objects.first()
            if route and bus and emp:
                shift = Shift.objects.create(
                    shift_id=shift_id if (shift_id and shift_id not in ("Unassigned Shift", "Standby / Unassigned")) else f"shift-{str(uuid.uuid4().int)[:6]}",
                    emp=emp,
                    bus=bus,
                    route=route,
                    status='Active'
                )
            else:
                return {"status": "error", "message": "No active shift found"}

        current_location = Point(longitude, latitude, srid=4326)

        # Save actual Telemetry to PostgreSQL
        BusLocation.objects.create(
            shift=shift,
            current_location=current_location,
            speed=speed,
            timestamp=timestamp
        )

        # Unified ETA computation (allow_live_refresh=False so 10s heartbeats never block on HTTP)
        eta_info = ETAService.compute_bus_eta(
            shift,
            bus_point=current_location,
            speed_kmh=speed,
            last_updated_at=timestamp,
            allow_live_refresh=False,
            max_live_fetches=0,
            only_next_stop=True,
        )
        if eta_info and eta_info["current_rs"]:
            current_stop_name = eta_info["current_stop_name"]
            next_stop_name = eta_info["next_stop_name"]
            eta_mins = eta_info["eta_minutes"] if eta_info["eta_minutes"] is not None else 0
        else:
            current_stop_name = "In Transit"
            next_stop_name = "Route End"
            eta_mins = 0

        condition = "Moving" if speed > 5 else "Stationary / Boarding"
        pax_today = Ticket.objects.filter(shift=shift).aggregate(pax=Sum('passenger_count'))['pax'] or 0

        return {
            "status": "success",
            "shift_id": shift.shift_id,
            "bus_id": shift.bus.bus_id,
            "bus_number": shift.bus.registration_number,
            "shift_status": shift.status,
            "current_stop": current_stop_name,
            "next_stop": next_stop_name,
            "eta_minutes": eta_mins,
            "condition": condition,
            "speed": speed,
            "passengers_count": pax_today,
            "processed": True
        }

class TicketingService:
    @staticmethod
    def issue_ticket(data):
        shift_id = data.get('shift_id')
        source_stop_id = data['source_stop_id']
        dest_stop_id = data['dest_stop_id']
        passenger_count = data['passenger_count']
        total_fare = Decimal(str(data['total_fare']))
        timestamp = data['timestamp']

        # Find source and destination stops by ID or Name
        source_stop = (
            Stop.objects.filter(stop_id=source_stop_id).first()
            or Stop.objects.filter(stop_name=source_stop_id).first()
        )
        dest_stop = (
            Stop.objects.filter(stop_id=dest_stop_id).first()
            or Stop.objects.filter(stop_name=dest_stop_id).first()
        )

        if not source_stop or not dest_stop:
            return {"status": "error", "message": "Invalid boarding or destination stop"}

        shift = Shift.objects.filter(shift_id=shift_id).first()
        if not shift:
            shift = Shift.objects.filter(status='Active').first()
        if not shift:
            # Auto-provision active shift linked to stop route so ticket and revenue are tracked in PostgreSQL
            route = source_stop.routestop_set.first().route if source_stop.routestop_set.exists() else Route.objects.first()
            bus = Bus.objects.first()
            emp = Employee.objects.filter(role='Conductor').first() or Employee.objects.first()
            if route and bus and emp:
                shift = Shift.objects.create(
                    shift_id=shift_id if (shift_id and shift_id not in ("Unassigned Shift", "Standby / Unassigned")) else f"shift-{str(uuid.uuid4().int)[:6]}",
                    emp=emp,
                    bus=bus,
                    route=route,
                    status='Active'
                )
            else:
                return {"status": "error", "message": "No active shift found"}

        # Generate unique ticket ID
        ticket_id = f"TKT-{shift.route.route_id.split('-')[-1]}-{str(uuid.uuid4().int)[:6]}"

        payment_method = data.get('payment_method', 'CASH').upper()
        if payment_method not in ('CASH', 'UPI'):
            payment_method = 'CASH'

        Ticket.objects.create(
            ticket_id=ticket_id,
            shift=shift,
            source_stop=source_stop,
            dest_stop=dest_stop,
            passenger_count=passenger_count,
            total_fare=total_fare,
            payment_method=payment_method,
            timestamp=timestamp
        )

        return {
            "status": "success",
            "ticket_id": ticket_id,
            "boarding": source_stop.stop_name,
            "destination": dest_stop.stop_name,
            "total_fare": float(total_fare),
            "payment_method": payment_method,
            "message": "Ticket logged securely in PostgreSQL."
        }

    @staticmethod
    def batch_issue_tickets(data):
        """
        STAGE 1 & 2: Batch Ingestion API for ETMs emerging from offline rural dead zones.
        Atomically processes an array of queued tickets from local storage.
        """
        shift_id = data.get('shift_id')
        shift = Shift.objects.filter(shift_id=shift_id).first()
        if not shift:
            shift = Shift.objects.filter(status='Active').first()
        if not shift:
            route = Route.objects.first()
            bus = Bus.objects.first()
            emp = Employee.objects.filter(role='Conductor').first() or Employee.objects.first()
            if route and bus and emp:
                shift = Shift.objects.create(
                    shift_id=shift_id if (shift_id and shift_id not in ("Unassigned Shift", "Standby / Unassigned")) else f"shift-{str(uuid.uuid4().int)[:6]}",
                    emp=emp,
                    bus=bus,
                    route=route,
                    status='Active'
                )
            else:
                return {"status": "error", "message": "No active shift found"}

        created_tickets = []
        duplicate_count = 0
        for item in data.get('tickets', []):
            t_id = item.get('ticket_id')
            if not t_id:
                t_id = f"TKT-{shift.route.route_id.split('-')[-1]}-{str(uuid.uuid4().int)[:6]}"

            if Ticket.objects.filter(ticket_id=t_id).exists():
                duplicate_count += 1
                continue

            source_stop = (
                Stop.objects.filter(stop_id=item['source_stop_id']).first()
                or Stop.objects.filter(stop_name=item['source_stop_id']).first()
            )
            dest_stop = (
                Stop.objects.filter(stop_id=item['dest_stop_id']).first()
                or Stop.objects.filter(stop_name=item['dest_stop_id']).first()
            )
            if not source_stop or not dest_stop:
                continue

            payment_method = item.get('payment_method', 'CASH').upper()
            if payment_method not in ('CASH', 'UPI'):
                payment_method = 'CASH'

            Ticket.objects.create(
                ticket_id=t_id,
                shift=shift,
                source_stop=source_stop,
                dest_stop=dest_stop,
                passenger_count=item.get('passenger_count', 1),
                total_fare=Decimal(str(item['total_fare'])),
                payment_method=payment_method,
                timestamp=item['timestamp']
            )
            created_tickets.append(t_id)

        totals = Ticket.objects.filter(shift=shift).aggregate(
            pax=Sum('passenger_count'),
            rev=Sum('total_fare'),
            cnt=Count('ticket_id')
        )

        return {
            "status": "success",
            "synced_count": len(created_tickets),
            "duplicates_skipped": duplicate_count,
            "shift_id": shift.shift_id,
            "total_shift_tickets": totals['cnt'] or 0,
            "total_shift_passengers": totals['pax'] or 0,
            "total_shift_revenue": float(totals['rev'] or 0),
            "message": f"Successfully ingested {len(created_tickets)} offline tickets into PostgreSQL."
        }

    @staticmethod
    def get_shift_ticket_summary(shift_id):
        """
        Returns full live shift ticket history and cash/UPI reconciliation from PostgreSQL.
        """
        shift = Shift.objects.filter(shift_id=shift_id).first()
        if not shift:
            shift = Shift.objects.filter(status='Active').first()
        if not shift:
            return {"status": "error", "message": "Shift not found"}

        tickets = Ticket.objects.filter(shift=shift).select_related('source_stop', 'dest_stop').order_by('-timestamp')
        ticket_list = [
            {
                "ticketId": t.ticket_id,
                "routeId": shift.route.route_id,
                "boardingStop": t.source_stop.stop_name,
                "destinationStop": t.dest_stop.stop_name,
                "fare": float(t.total_fare),
                "passengerCount": t.passenger_count,
                "paymentMode": t.payment_method.lower(),
                "timestamp": t.timestamp.isoformat(),
            }
            for t in tickets
        ]

        cash_agg = Ticket.objects.filter(shift=shift, payment_method='CASH').aggregate(
            rev=Sum('total_fare'), count=Count('ticket_id')
        )
        upi_agg = Ticket.objects.filter(shift=shift, payment_method='UPI').aggregate(
            rev=Sum('total_fare'), count=Count('ticket_id')
        )
        totals = Ticket.objects.filter(shift=shift).aggregate(
            rev=Sum('total_fare'), pax=Sum('passenger_count'), count=Count('ticket_id')
        )

        return {
            "shift_id": shift.shift_id,
            "bus_number": shift.bus.registration_number,
            "bus_id": shift.bus.bus_id,
            "conductor_name": shift.emp.name,
            "conductor_id": shift.emp.emp_id,
            "route_name": shift.route.route_name,
            "status": shift.status,
            "total_tickets": totals['count'] or 0,
            "total_passengers": totals['pax'] or 0,
            "total_revenue": float(totals['rev'] or 0),
            "cash_revenue": float(cash_agg['rev'] or 0),
            "cash_tickets": cash_agg['count'] or 0,
            "upi_revenue": float(upi_agg['rev'] or 0),
            "upi_tickets": upi_agg['count'] or 0,
            "tickets": ticket_list
        }



# ============================================================
# STAGE 3 — Admin Route Management Service
# ============================================================

class AdminRouteManagementService:
    @staticmethod
    def list_routes():
        """Returns all routes with their stops and fare rules."""
        routes = Route.objects.prefetch_related('route_stops__stop', 'fare_rules').all().order_by('route_id')
        result = []
        for r in routes:
            fare_rule = r.fare_rules.first()
            route_stops = r.route_stops.select_related('stop').order_by('sequence')
            result.append({
                "route_id": r.route_id,
                "route_name": r.route_name,
                "fare_rule": {
                    "base_fare": float(fare_rule.base_fare) if fare_rule else None,
                    "per_km_rate": float(fare_rule.per_km_rate) if fare_rule else None,
                },
                "stops": [
                    {
                        "stop_id": rs.stop.stop_id,
                        "stop_name": rs.stop.stop_name,
                        "sequence": rs.sequence,
                        "distance_km": rs.distance_km,
                        "latitude": rs.stop.gps_location.y if rs.stop.gps_location else None,
                        "longitude": rs.stop.gps_location.x if rs.stop.gps_location else None,
                    }
                    for rs in route_stops
                ],
            })
        return result

    @staticmethod
    def create_route(data):
        """
        Creates a Route, its Stop sequence, and FareRule in one call.
        payload: { route_id, route_name, base_fare, per_km_rate, stops: [{stop_id, stop_name, sequence, distance_km, latitude, longitude}] }
        """
        from decimal import Decimal
        route_id = data["route_id"]
        if Route.objects.filter(route_id=route_id).exists():
            return {"status": "error", "message": f"Route {route_id} already exists."}

        route = Route.objects.create(route_id=route_id, route_name=data["route_name"])
        FareRule.objects.create(
            route=route,
            base_fare=Decimal(str(data.get("base_fare", "10.00"))),
            per_km_rate=Decimal(str(data.get("per_km_rate", "1.50"))),
        )

        for s in data.get("stops", []):
            stop, _ = Stop.objects.get_or_create(
                stop_id=s["stop_id"],
                defaults={
                    "stop_name": s["stop_name"],
                    "gps_location": Point(float(s["longitude"]), float(s["latitude"]), srid=4326),
                }
            )
            RouteStop.objects.get_or_create(
                route=route,
                stop=stop,
                defaults={"sequence": s["sequence"], "distance_km": float(s["distance_km"])},
            )

        return {
            "status": "success",
            "route_id": route.route_id,
            "route_name": route.route_name,
            "stops_created": len(data.get("stops", [])),
            "message": f"Route {route_id} created with {len(data.get('stops', []))} stops.",
        }

    @staticmethod
    def update_route(route_id, data):
        """
        Updates an existing Route, its stops, and fare rule.
        """
        try:
            route = Route.objects.get(route_id=route_id)
        except Route.DoesNotExist:
            return {"status": "error", "message": f"Route {route_id} not found."}

        if "route_name" in data and data["route_name"]:
            route.route_name = data["route_name"].strip()
            route.save(update_fields=["route_name"])

        # Update fare rule
        fare_rule = route.fare_rules.first()
        base_fare = Decimal(str(data.get("base_fare", fare_rule.base_fare if fare_rule else "10.00")))
        per_km_rate = Decimal(str(data.get("per_km_rate", fare_rule.per_km_rate if fare_rule else "1.50")))
        if fare_rule:
            fare_rule.base_fare = base_fare
            fare_rule.per_km_rate = per_km_rate
            fare_rule.save(update_fields=["base_fare", "per_km_rate"])
        else:
            FareRule.objects.create(route=route, base_fare=base_fare, per_km_rate=per_km_rate)

        # Update stops sequence if provided
        if "stops" in data and data["stops"]:
            RouteStop.objects.filter(route=route).delete()
            for s in data["stops"]:
                stop, _ = Stop.objects.get_or_create(
                    stop_id=s["stop_id"],
                    defaults={
                        "stop_name": s["stop_name"],
                        "gps_location": Point(float(s["longitude"]), float(s["latitude"]), srid=4326),
                    }
                )
                RouteStop.objects.create(
                    route=route,
                    stop=stop,
                    sequence=s["sequence"],
                    distance_km=float(s["distance_km"])
                )

        return {
            "status": "success",
            "route_id": route.route_id,
            "route_name": route.route_name,
            "message": f"Route {route_id} updated successfully.",
        }

    @staticmethod
    def delete_route(route_id):
        """
        Deletes a Route.
        Prevents deletion if there are active shifts operating on the route.
        """
        try:
            route = Route.objects.get(route_id=route_id)
        except Route.DoesNotExist:
            return {"status": "error", "message": f"Route {route_id} not found."}

        if Shift.objects.filter(route=route, status='Active').exists():
            return {
                "status": "error",
                "message": f"Cannot delete Route {route_id} because an active shift is currently operating on it."
            }

        route_name = route.route_name
        route.delete()
        return {
            "status": "success",
            "message": f"Route {route_id} ('{route_name}') and associated stop links deleted successfully."
        }

    @staticmethod
    def list_stops():
        """Returns all registered stops for reference."""
        return [
            {
                "stop_id": s.stop_id,
                "stop_name": s.stop_name,
                "latitude": s.gps_location.y if s.gps_location else None,
                "longitude": s.gps_location.x if s.gps_location else None,
            }
            for s in Stop.objects.all().order_by("stop_name")
        ]

    @staticmethod
    def create_stop(data):
        """Creates or updates a single stop with GPS location from map click."""
        import re, uuid
        stop_name = data.get('stop_name')
        lat = float(data.get('latitude'))
        lng = float(data.get('longitude'))
        stop_id = data.get('stop_id')
        if not stop_id:
            clean_prefix = re.sub(r'[^A-Za-z0-9]', '', stop_name)[:3].upper() or "STP"
            stop_id = f"STP-{clean_prefix}-{str(uuid.uuid4().int)[:4]}"

        stop, created = Stop.objects.get_or_create(
            stop_id=stop_id,
            defaults={
                "stop_name": stop_name,
                "gps_location": Point(lng, lat, srid=4326),
            }
        )
        if not created:
            stop.stop_name = stop_name
            stop.gps_location = Point(lng, lat, srid=4326)
            stop.save()

        return {
            "status": "success",
            "stop_id": stop.stop_id,
            "stop_name": stop.stop_name,
            "latitude": stop.gps_location.y,
            "longitude": stop.gps_location.x,
            "message": f"Stop '{stop_name}' registered successfully."
        }


# ============================================================
# STAGE 3 — Admin Command Center Services
# ============================================================

class AdminFleetService:
    @staticmethod
    def get_fleet_status():
        """
        Returns all active shifts with the latest GPS location for each bus,
        fleet KPIs, route occupancy analytics, and real-time AI intelligence alerts.
        """
        active_shifts = (
            Shift.objects.filter(status='Active')
            .select_related('bus', 'route', 'emp')
        )

        fleet = []
        for shift in active_shifts:
            latest_location = (
                BusLocation.objects.filter(shift=shift)
                .order_by('-timestamp')
                .first()
            )

            today_tickets = Ticket.objects.filter(shift=shift).aggregate(
                total_passengers=Sum('passenger_count'),
                total_revenue=Sum('total_fare'),
                ticket_count=Count('ticket_id'),
            )

            passengers_today = today_tickets['total_passengers'] or 0
            revenue_today = float(today_tickets['total_revenue'] or 0)
            capacity = shift.bus.capacity_total
            seated_cap = 45

            fleet.append({
                "shift_id": shift.shift_id,
                "bus_id": shift.bus.bus_id,
                "bus_number": shift.bus.registration_number,
                "capacity_total": capacity,
                "seated_capacity": seated_cap,
                "route_id": shift.route.route_id,
                "route_name": shift.route.route_name,
                "conductor_id": shift.emp.emp_id,
                "conductor_name": shift.emp.name,
                "status": shift.status,
                "occupancy_rate": f"{passengers_today}/{capacity}",
                "is_critical": passengers_today >= seated_cap,
                "last_seen": {
                    "latitude": latest_location.current_location.y if latest_location else 20.7002,
                    "longitude": latest_location.current_location.x if latest_location else 77.0082,
                    "speed": latest_location.speed if latest_location else 0,
                    "timestamp": latest_location.timestamp.isoformat() if latest_location else None,
                } if latest_location else None,
                "live_stats": {
                    "passengers_today": passengers_today,
                    "revenue_today": revenue_today,
                    "tickets_issued": today_tickets['ticket_count'] or 0,
                }
            })

        # Summary KPIs
        total_buses = Bus.objects.count()
        active_buses = active_shifts.count()
        total_conductors = Employee.objects.filter(role='Conductor').count()

        # Occupancy Analytics per Route
        routes = Route.objects.all()
        occupancy_analytics = []
        for r in routes:
            r_tickets = Ticket.objects.filter(shift__route=r).aggregate(
                pax=Sum('passenger_count')
            )
            pax_count = r_tickets['pax'] or 0
            occupancy_analytics.append({
                "route_id": r.route_id,
                "route_name": r.route_name,
                "passengers": pax_count,
                "seated_limit": 45,
                "total_capacity": 56,
                "is_surge": pax_count >= 45,
            })

        # AI Engine Alerts (Generated from real telemetry & passenger load)
        ai_alerts = []

        # 1. Open SOS alerts from conductors take highest priority
        open_sos = Incident.objects.filter(status='OPEN', severity='SOS').first()
        if open_sos:
            ai_alerts.append({
                "id": open_sos.incident_id,
                "type": "SOS",
                "title": "EMERGENCY: Conductor SOS Triggered",
                "message": f"Bus {open_sos.shift.bus.registration_number} reported: {open_sos.message}",
                "location": f"{open_sos.location.y:.4f}, {open_sos.location.x:.4f}" if open_sos.location else None,
                "action": "Dispatch Emergency Vehicle",
                "severity": "danger",
            })

        # 2. Demand Surge detection
        high_load_route = next((item for item in occupancy_analytics if item["is_surge"]), None)
        if high_load_route:
            ai_alerts.append({
                "id": f"AI-SURGE-{high_load_route['route_id']}",
                "type": "SURGE",
                "is_surge": True,
                "title": "Demand Surge Detected",
                "message": f"High volume on {high_load_route['route_name']} ({high_load_route['passengers']} passengers). Seated capacity (45) exceeded.",
                "suggestion": "Deploy standby Short-Trip bus to absorb intermediate boarding bottleneck.",
                "action": "Approve Short-Trip Deployment",
                "severity": "danger",
            })
        else:
            ai_alerts.append({
                "id": "AI-NORMAL-STATUS",
                "type": "NORMAL",
                "is_surge": False,
                "title": "Fleet Capacity Normal",
                "message": "All active routes operating within seated capacity limits (< 45 pax).",
                "suggestion": "No standby bus deployments required. Operating on scheduled timetable.",
                "action": "Standby on Depot Hold",
                "severity": "info",
            })

        # 3. Telemetry excessive idling check
        idling_bus = next((b for b in fleet if b['last_seen'] and b['last_seen']['speed'] == 0), None)
        if idling_bus:
            ai_alerts.append({
                "id": "AI-IDLE-01",
                "type": "IDLING",
                "title": "Telematics: Stationary / Idling",
                "message": f"Bus {idling_bus['bus_number']} stationary at {idling_bus['route_name'].split('(')[0].strip()}. Schedule adherence monitored.",
                "suggestion": "ETA dynamically adjusted (+8 mins).",
                "severity": "warning",
            })

        return {
            "fleet": fleet,
            "summary": {
                "active_buses": active_buses,
                "total_buses": total_buses,
                "total_conductors": total_conductors,
            },
            "occupancy_analytics": occupancy_analytics,
            "ai_alerts": ai_alerts,
        }


class AdminShiftService:
    @staticmethod
    def get_dispatch_options():
        """Returns registered conductors, buses, and routes to populate dispatch forms."""
        conductors = list(
            Employee.objects.filter(role='Conductor')
            .values('emp_id', 'name')
            .order_by('emp_id')
        )
        buses = list(
            Bus.objects.all()
            .values('bus_id', 'registration_number', 'capacity_total')
            .order_by('bus_id')
        )
        routes = list(
            Route.objects.all()
            .values('route_id', 'route_name')
            .order_by('route_id')
        )
        return {
            "conductors": conductors,
            "buses": buses,
            "routes": routes
        }

    @staticmethod
    def list_shifts():
        """Returns all shifts (active + completed) for management view, including stop progress."""
        shifts = (
            Shift.objects.all()
            .select_related('bus', 'route', 'emp')
            .order_by('-status')  # Active first
        )
        result = []
        for s in shifts:
            route_stops = s.route.route_stops.select_related('stop').order_by('sequence')
            stops_list = [
                {
                    "stop_id": rs.stop.stop_id,
                    "stop_name": rs.stop.stop_name,
                    "sequence": rs.sequence,
                    "distance_km": rs.distance_km,
                }
                for rs in route_stops
            ]

            current_stop_idx = 0
            if stops_list:
                latest_loc = BusLocation.objects.filter(shift=s).order_by('-timestamp').first()
                if latest_loc and latest_loc.current_location:
                    stop_ids = [st["stop_id"] for st in stops_list]
                    closest_stop = (
                        Stop.objects.filter(stop_id__in=stop_ids)
                        .annotate(dist=Distance('gps_location', latest_loc.current_location))
                        .order_by('dist')
                        .first()
                    )
                    if closest_stop:
                        for idx, st in enumerate(stops_list):
                            if st["stop_id"] == closest_stop.stop_id:
                                current_stop_idx = idx
                                break

            total_stops = len(stops_list)
            progress_pct = 0
            if total_stops > 1:
                progress_pct = round((current_stop_idx / (total_stops - 1)) * 100)

            result.append({
                "shift_id": s.shift_id,
                "status": s.status,
                "bus_number": s.bus.registration_number,
                "route_name": s.route.route_name,
                "conductor_name": s.emp.name,
                "conductor_id": s.emp.emp_id,
                "route_id": s.route.route_id,
                "bus_id": s.bus.bus_id,
                "stops": stops_list,
                "current_stop_index": current_stop_idx,
                "current_stop_name": stops_list[current_stop_idx]["stop_name"] if stops_list else None,
                "total_stops": total_stops,
                "progress_percent": progress_pct,
            })
        return result

    @staticmethod
    def create_shift(data):
        """
        Creates a new shift. Requires emp_id, bus_id, route_id.
        Auto-generates shift_id. If the same conductor/bus already has an Active
        shift, it is closed first so only one active shift per conductor/bus exists.
        """
        emp_id = data.get('emp_id')
        bus_id = data.get('bus_id')
        route_id = data.get('route_id')

        try:
            emp = Employee.objects.get(emp_id=emp_id)
        except Employee.DoesNotExist:
            return {"status": "error", "message": f"Employee {emp_id} not found"}

        try:
            bus = Bus.objects.get(bus_id=bus_id)
        except Bus.DoesNotExist:
            return {"status": "error", "message": f"Bus {bus_id} not found"}

        try:
            route = Route.objects.get(route_id=route_id)
        except Route.DoesNotExist:
            return {"status": "error", "message": f"Route {route_id} not found"}

        # Close any prior active shifts for this conductor or bus
        Shift.objects.filter(emp=emp, status='Active').update(status='Completed')
        Shift.objects.filter(bus=bus, status='Active').update(status='Completed')

        shift_id = f"shift-{str(uuid.uuid4().int)[:6]}"
        shift = Shift.objects.create(
            shift_id=shift_id,
            emp=emp,
            bus=bus,
            route=route,
            status='Active'
        )

        return {
            "status": "success",
            "shift_id": shift.shift_id,
            "conductor": emp.name,
            "bus_number": bus.registration_number,
            "route": route.route_name,
            "message": "Shift created. ETM will pick it up on next sync."
        }

    @staticmethod
    def close_shift(shift_id):
        """Marks a shift as Completed."""
        try:
            shift = Shift.objects.get(shift_id=shift_id)
        except Shift.DoesNotExist:
            return {"status": "error", "message": "Shift not found"}

        if shift.status == 'Completed':
            return {"status": "error", "message": "Shift is already completed"}

        shift.status = 'Completed'
        shift.save(update_fields=['status'])

        return {"status": "success", "shift_id": shift_id, "message": "Shift closed"}

    @staticmethod
    def reassign_bus(shift_id, new_bus_id):
        """Swaps the assigned bus mid-route for a breakdown or emergency without losing shift data."""
        try:
            shift = Shift.objects.get(shift_id=shift_id)
        except Shift.DoesNotExist:
            return {"status": "error", "message": "Shift not found"}

        if shift.status != 'Active':
            return {"status": "error", "message": "Cannot reassign a non-active shift"}

        try:
            new_bus = Bus.objects.get(bus_id=new_bus_id)
        except Bus.DoesNotExist:
            return {"status": "error", "message": f"Bus {new_bus_id} not found"}

        # Release target bus if currently bound to any active shift
        Shift.objects.filter(bus=new_bus, status='Active').exclude(shift_id=shift_id).update(status='Completed')

        old_bus_number = shift.bus.registration_number
        shift.bus = new_bus
        shift.save(update_fields=['bus'])

        return {
            "status": "success",
            "shift_id": shift_id,
            "old_bus": old_bus_number,
            "new_bus": new_bus.registration_number,
            "message": f"Bus dynamically swapped from {old_bus_number} to {new_bus.registration_number} for shift {shift_id}."
        }


class AdminRevenueService:
    @staticmethod
    def get_summary():
        """
        Returns total revenue split by payment method (CASH vs UPI),
        broken down per route and per conductor. Reads from real Ticket table.
        """
        totals = Ticket.objects.aggregate(
            total_revenue=Sum('total_fare'),
            total_passengers=Sum('passenger_count'),
            total_tickets=Count('ticket_id'),
        )

        cash_total = Ticket.objects.filter(payment_method='CASH').aggregate(
            amount=Sum('total_fare'), count=Count('ticket_id')
        )
        upi_total = Ticket.objects.filter(payment_method='UPI').aggregate(
            amount=Sum('total_fare'), count=Count('ticket_id')
        )

        # Revenue per route
        per_route = (
            Ticket.objects.values('shift__route__route_name')
            .annotate(revenue=Sum('total_fare'), passengers=Sum('passenger_count'))
            .order_by('-revenue')
        )

        # Revenue per conductor
        per_conductor = (
            Ticket.objects.values('shift__emp__name', 'shift__emp__emp_id')
            .annotate(revenue=Sum('total_fare'), tickets=Count('ticket_id'))
            .order_by('-revenue')
        )

        return {
            "total_revenue": float(totals['total_revenue'] or 0),
            "total_passengers": totals['total_passengers'] or 0,
            "total_tickets": totals['total_tickets'] or 0,
            "cash": {
                "amount": float(cash_total['amount'] or 0),
                "tickets": cash_total['count'] or 0,
            },
            "upi": {
                "amount": float(upi_total['amount'] or 0),
                "tickets": upi_total['count'] or 0,
            },
            "per_route": [
                {
                    "route": r['shift__route__route_name'],
                    "revenue": float(r['revenue'] or 0),
                    "passengers": r['passengers'] or 0,
                }
                for r in per_route
            ],
            "per_conductor": [
                {
                    "conductor": c['shift__emp__name'],
                    "emp_id": c['shift__emp__emp_id'],
                    "revenue": float(c['revenue'] or 0),
                    "tickets": c['tickets'] or 0,
                }
                for c in per_conductor
            ],
        }


class AdminIncidentService:
    @staticmethod
    def list_incidents():
        """Returns all incidents, newest first."""
        incidents = (
            Incident.objects.all()
            .select_related('shift__bus', 'shift__emp', 'shift__route')
            .order_by('-timestamp')
        )
        result = []
        for inc in incidents:
            result.append({
                "incident_id": inc.incident_id,
                "severity": inc.severity,
                "message": inc.message,
                "status": inc.status,
                "timestamp": inc.timestamp.isoformat(),
                "resolved_at": inc.resolved_at.isoformat() if inc.resolved_at else None,
                "resolved_by": inc.resolved_by.emp_id if inc.resolved_by else None,
                "shift_id": inc.shift.shift_id,
                "conductor_name": inc.shift.emp.name,
                "bus_number": inc.shift.bus.registration_number,
                "route_name": inc.shift.route.route_name,
                "location": {
                    "latitude": inc.location.y,
                    "longitude": inc.location.x,
                } if inc.location else None,
            })
        return result

    @staticmethod
    def create_incident(data):
        """
        Called by ETM when conductor presses SOS or raises a warning.
        """
        shift_id = data.get('shift_id')
        shift = Shift.objects.filter(shift_id=shift_id).first()
        if not shift:
            shift = Shift.objects.filter(status='Active').first()
        if not shift:
            route = Route.objects.first()
            bus = Bus.objects.first()
            emp = Employee.objects.filter(role='Conductor').first() or Employee.objects.first()
            if route and bus and emp:
                shift = Shift.objects.create(
                    shift_id=shift_id if (shift_id and shift_id not in ("Unassigned Shift", "Standby / Unassigned")) else f"shift-{str(uuid.uuid4().int)[:6]}",
                    emp=emp,
                    bus=bus,
                    route=route,
                    status='Active'
                )
            else:
                return {"status": "error", "message": "No active shift found"}

        lat = data.get('latitude')
        lng = data.get('longitude')
        location = Point(float(lng), float(lat), srid=4326) if lat and lng else None

        incident_id = f"INC-{str(uuid.uuid4().int)[:8]}"
        incident = Incident.objects.create(
            incident_id=incident_id,
            shift=shift,
            severity=data.get('severity', 'SOS'),
            message=data.get('message', 'Emergency alert from ETM'),
            location=location,
            status='OPEN',
            timestamp=timezone.now(),
        )

        return {
            "status": "success",
            "incident_id": incident.incident_id,
            "severity": incident.severity,
            "message": "Incident logged. Admin dashboard alerted."
        }

    @staticmethod
    def acknowledge_incident(incident_id):
        """Silences the incident in the command center UI by marking it ACKNOWLEDGED."""
        try:
            incident = Incident.objects.get(incident_id=incident_id)
        except Incident.DoesNotExist:
            return {"status": "error", "message": "Incident not found"}

        incident.status = 'ACKNOWLEDGED'
        incident.save(update_fields=['status'])

        return {
            "status": "success",
            "incident_id": incident_id,
            "incident_status": "ACKNOWLEDGED",
            "message": f"Incident {incident_id} acknowledged and silenced."
        }

    @staticmethod
    def resolve_incident(incident_id, resolved_by=None):
        """Transitions an OPEN or ACKNOWLEDGED incident to RESOLVED (idempotent)."""
        incident = Incident.objects.select_related('resolved_by').filter(incident_id=incident_id).first()
        if not incident:
            return {"status": "error", "message": "Incident not found"}, 404

        already_resolved = incident.status == 'RESOLVED'
        if not already_resolved:
            incident.status = 'RESOLVED'
            if not incident.resolved_at:
                incident.resolved_at = timezone.now()
            if resolved_by is not None and incident.resolved_by_id is None:
                incident.resolved_by = resolved_by
            incident.save(update_fields=['status', 'resolved_at', 'resolved_by'])

        return {
            "status": "success",
            "incident_id": incident.incident_id,
            "incident_status": incident.status,
            "already_resolved": already_resolved,
            "resolved_at": incident.resolved_at.isoformat() if incident.resolved_at else None,
            "resolved_by": incident.resolved_by.emp_id if incident.resolved_by else None,
            "message": (
                f"Incident {incident_id} already resolved."
                if already_resolved
                else f"Incident {incident_id} marked RESOLVED."
            ),
        }, 200


# ============================================================
# STAGE 3 — Dynamic Fare Control Service
# ============================================================

class FareControlService:
    @staticmethod
    def get_fare_controls():
        """Returns all routes with base fare, per km rate, and active discount percentage."""
        rules = FareRule.objects.select_related('route').all().order_by('route__route_id')
        return [
            {
                "route_id": r.route.route_id,
                "route_name": r.route.route_name,
                "base_fare": float(r.base_fare),
                "per_km_rate": float(r.per_km_rate),
                "discount_percentage": float(getattr(r, 'discount_percentage', 0) or 0),
            }
            for r in rules
        ]

    @staticmethod
    def update_fare_control(data):
        """Updates discount percentage or rates across one or all routes."""
        route_id = data.get('route_id')
        discount = Decimal(str(data.get('discount_percentage', '0.00')))

        if route_id and route_id != 'ALL':
            rules = FareRule.objects.filter(route__route_id=route_id)
        else:
            rules = FareRule.objects.all()

        updated_count = 0
        for rule in rules:
            if 'discount_percentage' in data:
                rule.discount_percentage = discount
            if 'base_fare' in data and data['base_fare'] is not None:
                rule.base_fare = Decimal(str(data['base_fare']))
            if 'per_km_rate' in data and data['per_km_rate'] is not None:
                rule.per_km_rate = Decimal(str(data['per_km_rate']))
            rule.save()
            updated_count += 1

        return {
            "status": "success",
            "updated_routes": updated_count,
            "discount_percentage": float(discount),
            "message": f"Updated dynamic fare controls for {updated_count} route(s)."
        }


# ============================================================
# STAGE 4 — Public Commuter Platform (Swaym Yatri) Services
# ============================================================

class PublicAuthService:
    OTP_TTL_SECONDS = 60
    OTP_REQUEST_WINDOW_SECONDS = 600
    OTP_REQUEST_LIMIT_PER_PHONE = 3
    OTP_REQUEST_LIMIT_PER_IP = 5
    OTP_ATTEMPT_LIMIT = 5

    @staticmethod
    def _phone_digest(phone_number):
        return hashlib.sha256(phone_number.encode()).hexdigest()

    @staticmethod
    def _otp_digest(phone_number, code):
        return hmac.new(
            settings.SECRET_KEY.encode(),
            f"{phone_number}:{code}".encode(),
            hashlib.sha256,
        ).hexdigest()

    @classmethod
    def _increment_within_limit(cls, key, limit):
        if cache.add(key, 1, timeout=cls.OTP_REQUEST_WINDOW_SECONDS):
            return True
        try:
            return cache.incr(key) <= limit
        except ValueError:
            return cache.add(key, 1, timeout=cls.OTP_REQUEST_WINDOW_SECONDS)

    @staticmethod
    def _mask_phone(phone_number):
        return f"{phone_number[:3]}{'*' * (len(phone_number) - 5)}{phone_number[-2:]}"

    @classmethod
    def issue_console_otp(cls, phone_number, client_ip):
        if not settings.DEBUG:
            return {"detail": "Phone sign-in is unavailable until SMS delivery is configured."}, 503

        phone_digest = cls._phone_digest(phone_number)
        ip_digest = hashlib.sha256((client_ip or "unknown").encode()).hexdigest()
        if not cls._increment_within_limit(f"otp:request:ip:{ip_digest}", cls.OTP_REQUEST_LIMIT_PER_IP):
            return {"detail": "Too many code requests. Try again later."}, 429
        if not cls._increment_within_limit(
            f"otp:request:phone:{phone_digest}",
            cls.OTP_REQUEST_LIMIT_PER_PHONE,
        ):
            return {"detail": "Too many code requests. Try again later."}, 429

        code = f"{secrets.randbelow(1_000_000):06d}"
        expires_at = time.time() + cls.OTP_TTL_SECONDS
        cache.set(
            f"otp:challenge:{phone_digest}",
            {
                "code_digest": cls._otp_digest(phone_number, code),
                "attempts": 0,
                "expires_at": expires_at,
            },
            timeout=cls.OTP_TTL_SECONDS,
        )
        logger.warning("Development OTP for %s: %s", cls._mask_phone(phone_number), code)
        return {"delivery_mode": "console", "expires_in": cls.OTP_TTL_SECONDS}, 200

    @classmethod
    def verify_console_otp(cls, phone_number, code):
        if not settings.DEBUG:
            return {"detail": "Phone sign-in is unavailable until SMS delivery is configured."}, 503

        key = f"otp:challenge:{cls._phone_digest(phone_number)}"
        challenge = cache.get(key)
        if challenge is None or challenge["expires_at"] <= time.time():
            cache.delete(key)
            return {"detail": "Code expired. Request a new one."}, 400

        if not hmac.compare_digest(challenge["code_digest"], cls._otp_digest(phone_number, code)):
            challenge["attempts"] += 1
            if challenge["attempts"] >= cls.OTP_ATTEMPT_LIMIT:
                cache.delete(key)
                return {"detail": "Too many incorrect codes. Request a new one."}, 429
            cache.set(
                key,
                challenge,
                timeout=max(1, math.ceil(challenge["expires_at"] - time.time())),
            )
            return {"detail": "Incorrect code."}, 400

        cache.delete(key)
        return {"phone_digest": cls._phone_digest(phone_number)}, 200


class PublicTransitService:
    STALE_THRESHOLD_SECONDS = 120

    @staticmethod
    def _ordered_route_stops(route):
        return list(
            RouteStop.objects.filter(route=route)
            .select_related('stop')
            .order_by('sequence')
        )

    @classmethod
    def _shift_live_state(cls, shift, ordered_stops=None):
        """Resolves latest BusLocation, directed edge snap + Mappls ETA, and Stage 4 crowdedness."""
        stops = ordered_stops if ordered_stops is not None else cls._ordered_route_stops(shift.route)
        latest_loc = BusLocation.objects.filter(shift=shift).order_by('-timestamp').first()
        now = timezone.now()

        if latest_loc and latest_loc.current_location:
            bus_point = latest_loc.current_location
            speed_kmh = float(latest_loc.speed or 0.0)
            last_updated_at = latest_loc.timestamp
            is_stale = (now - latest_loc.timestamp) > timedelta(seconds=cls.STALE_THRESHOLD_SECONDS)
        else:
            closest_rs = stops[0] if stops else None
            if not closest_rs or not closest_rs.stop.gps_location:
                return None
            bus_point = closest_rs.stop.gps_location
            speed_kmh = 0.0
            last_updated_at = now
            is_stale = True

        eta_info = ETAService.compute_bus_eta(
            shift,
            ordered_stops=stops,
            bus_point=bus_point,
            speed_kmh=speed_kmh,
            last_updated_at=last_updated_at,
            is_stale=is_stale,
            allow_live_refresh=True,
            max_live_fetches=1,
            only_next_stop=True,
        )
        if not eta_info:
            return None

        closest_rs = eta_info["current_rs"]
        next_rs = eta_info["next_rs"] or closest_rs
        eta_minutes = eta_info["eta_minutes"]

        pax = Ticket.objects.filter(shift=shift).aggregate(pax=Sum('passenger_count'))['pax'] or 0
        capacity = shift.bus.capacity_total or 56
        crowdedness_level, crowdedness_label = _crowdedness_summary(pax, capacity)
        crowd_status = _crowd_status_tier(pax, capacity)

        return {
            "shift": shift,
            "bus_point": bus_point,
            "current_rs": closest_rs,
            "next_rs": next_rs,
            "eta_minutes": eta_minutes,
            "speed_kmh": speed_kmh,
            "last_updated_at": last_updated_at,
            "is_stale": is_stale,
            "passenger_count": pax,
            "capacity_total": capacity,
            "crowd_status": crowd_status,
            "crowdedness_level": crowdedness_level,
            "crowdedness_label": crowdedness_label,
        }

    @staticmethod
    def _build_route_payload_parts(ordered_stops, fare_rule_obj):
        fare_entries, base_fare, per_km_rate, discount_pct = _compute_fare_matrix(ordered_stops, fare_rule_obj)
        route_stops_payload = [
            {
                "stop_id": rs.stop.stop_id,
                "stop_name": rs.stop.stop_name,
                "name": rs.stop.stop_name,
                "code": rs.stop.stop_id,
                "latitude": rs.stop.gps_location.y if rs.stop.gps_location else None,
                "longitude": rs.stop.gps_location.x if rs.stop.gps_location else None,
                "sequence": rs.sequence,
                "distance_km": rs.distance_km,
            }
            for rs in ordered_stops
        ]
        fares_payload = [
            {
                "from_stop_id": e["from_stop_id"],
                "to_stop_id": e["to_stop_id"],
                "fare": e["fare"],
            }
            for e in fare_entries
        ]
        concessions_payload = {
            "mahila_sanman_discount_pct": 50,
            "senior_citizen_75_plus_free": True,
            "child_discount_pct": 50,
            "midday_discount_pct": discount_pct,
            "notes": "Mahila Sanman Yojana 50% off; Senior Citizens (75+) free; Children (5-12) 50% off.",
        }
        return route_stops_payload, fares_payload, concessions_payload, base_fare, per_km_rate, discount_pct

    @staticmethod
    def _route_matches_stops(ordered_stops, origin_id, destination_id):
        positions = {rs.stop.stop_id: rs.sequence for rs in ordered_stops}
        if origin_id and destination_id:
            return (
                origin_id in positions
                and destination_id in positions
                and positions[destination_id] > positions[origin_id]
            )
        if origin_id:
            return origin_id in positions
        if destination_id:
            return destination_id in positions
        return True

    @classmethod
    def list_routes(cls, filters):
        query = (filters.get("q") or "").casefold()
        origin_id = filters.get("origin_stop_id")
        destination_id = filters.get("destination_stop_id")

        active_shifts_by_route = {}
        for s in Shift.objects.filter(status='Active').select_related('bus', 'route'):
            active_shifts_by_route.setdefault(s.route_id, []).append(s)

        results = []
        for route in Route.objects.prefetch_related('route_stops__stop', 'fare_rules').all().order_by('route_id'):
            if query and query not in route.route_id.casefold() and query not in route.route_name.casefold():
                continue
            ordered_stops = sorted(route.route_stops.all(), key=lambda rs: rs.sequence)
            if not cls._route_matches_stops(ordered_stops, origin_id, destination_id):
                continue

            route_shifts = active_shifts_by_route.get(route.route_id, [])
            if destination_id and route_shifts:
                positions = {rs.stop.stop_id: rs.sequence for rs in ordered_stops}
                dest_seq = positions.get(destination_id)
                active_bus_count = 0
                for shift in route_shifts:
                    state = cls._shift_live_state(shift, ordered_stops)
                    if not state:
                        continue
                    cur_rs = state["current_rs"]
                    if cur_rs and dest_seq is not None and cur_rs.sequence <= dest_seq:
                        active_bus_count += 1
            else:
                active_bus_count = len(route_shifts)

            fare_rules = list(route.fare_rules.all())
            fare_rule_obj = fare_rules[0] if fare_rules else None
            route_stops_payload, fares_payload, concessions_payload, _, _, _ = cls._build_route_payload_parts(
                ordered_stops, fare_rule_obj
            )

            results.append({
                "route_id": route.route_id,
                "route_name": route.route_name,
                "origin_stop_id": ordered_stops[0].stop.stop_id if ordered_stops else None,
                "destination_stop_id": ordered_stops[-1].stop.stop_id if ordered_stops else None,
                "stop_count": len(ordered_stops),
                "active_bus_count": active_bus_count,
                "stops": route_stops_payload,
                "fares": fares_payload,
                "concessions": concessions_payload,
            })
        return {"data_source": "live", "routes": results}

    @classmethod
    def get_route_detail(cls, route_id):
        route = Route.objects.filter(route_id=route_id).first()
        if route is None:
            return None

        ordered_stops = cls._ordered_route_stops(route)
        fare_rule_obj = FareRule.objects.filter(route=route).first()
        route_stops_payload, fares_payload, concessions_payload, base_fare, per_km_rate, discount_pct = (
            cls._build_route_payload_parts(ordered_stops, fare_rule_obj)
        )
        fare_rule_payload = (
            {
                "base_fare": base_fare,
                "per_km_rate": per_km_rate,
                "discount_percentage": Decimal(str(discount_pct)).quantize(Decimal('0.01')),
            }
            if fare_rule_obj else None
        )
        return {
            "data_source": "live",
            "route_id": route.route_id,
            "route_name": route.route_name,
            "route_stops": route_stops_payload,
            "fare_rule": fare_rule_payload,
            "fares": fares_payload,
            "concessions": concessions_payload,
        }

    @staticmethod
    def list_stops(query=None):
        """Reuses AdminRouteManagementService.list_stops() with optional search filter."""
        stops = [
            {
                **s,
                "name": s["stop_name"],
                "code": s["stop_id"],
            }
            for s in AdminRouteManagementService.list_stops()
        ]
        normalized_query = (query or "").casefold()
        if normalized_query:
            stops = [s for s in stops if normalized_query in s["stop_name"].casefold()]
        return {"data_source": "live", "stops": stops}

    @classmethod
    def list_live_buses(cls, route_id=None, destination_stop_id=None):
        shifts_qs = Shift.objects.filter(status='Active').select_related('bus', 'route')
        if route_id:
            shifts_qs = shifts_qs.filter(route_id=route_id)

        buses = []
        route_stops_cache = {}
        for shift in shifts_qs:
            if shift.route_id not in route_stops_cache:
                route_stops_cache[shift.route_id] = cls._ordered_route_stops(shift.route)
            ordered_stops = route_stops_cache[shift.route_id]
            state = cls._shift_live_state(shift, ordered_stops)
            if not state:
                continue
            current_rs = state["current_rs"]
            next_rs = state["next_rs"]

            if destination_stop_id:
                positions = {rs.stop.stop_id: rs.sequence for rs in ordered_stops}
                dest_seq = positions.get(destination_stop_id)
                if dest_seq is None or current_rs is None or current_rs.sequence > dest_seq:
                    continue

            buses.append({
                "bus_id": shift.bus.bus_id,
                "bus_registration": shift.bus.registration_number,
                "route_id": shift.route.route_id,
                "current_stop_id": current_rs.stop.stop_id if current_rs else None,
                "current_stop_name": current_rs.stop.stop_name if current_rs else "In Transit",
                "next_stop_id": next_rs.stop.stop_id if next_rs else None,
                "next_stop_name": next_rs.stop.stop_name if next_rs else "Route End",
                "eta_minutes": state["eta_minutes"],
                "latitude": state["bus_point"].y,
                "longitude": state["bus_point"].x,
                "speed_kmh": state["speed_kmh"],
                "last_updated_at": state["last_updated_at"],
                "is_stale": state["is_stale"],
                "data_source": "live",
                "passenger_count": state["passenger_count"],
                "capacity_total": state["capacity_total"],
                "crowd_status": state["crowd_status"],
                "crowdedness_level": state["crowdedness_level"],
                "crowdedness_label": state["crowdedness_label"],
            })
        return {"data_source": "live", "buses": buses}

    @classmethod
    def get_bus_eta(cls, bus_id, stop_id=None):
        shift = Shift.objects.filter(bus__bus_id=bus_id, status='Active').select_related('bus', 'route').first()
        if shift is None:
            return {"error": "No active bus found."}, 404

        if stop_id is not None:
            stop_on_route = RouteStop.objects.filter(route=shift.route, stop__stop_id=stop_id).select_related('stop').first()
            if stop_on_route is None:
                return {"error": "Stop is not on the bus's active route."}, 404

        eta_info = ETAService.compute_bus_eta(
            shift,
            target_stop_id=stop_id,
            allow_live_refresh=True,
            max_live_fetches=2,
        )
        if not eta_info:
            return {"error": "Bus location is not available yet."}, 404

        return {
            "bus_id": eta_info["bus_id"],
            "stop_id": eta_info["stop_id"],
            "distance_km": eta_info["distance_km"],
            "eta_minutes": eta_info["eta_minutes"],
            "speed_kmh": eta_info["speed_kmh"],
            "last_updated_at": eta_info["last_updated_at"],
            "is_stale": eta_info["is_stale"],
            "data_source": eta_info["data_source"],
            "passed": eta_info["passed"],
            "eta_source": eta_info["eta_source"],
            "traffic_updated_at": eta_info["traffic_updated_at"],
            "dwell_seconds_per_stop": eta_info["dwell_seconds_per_stop"],
            "congestion_ratio": eta_info["congestion_ratio"],
            "congestion_scope": eta_info["congestion_scope"],
            "traffic_basis": eta_info["traffic_basis"],
            "attribution": eta_info["attribution"],
            "upcoming_stops": eta_info["upcoming_stops"],
        }, 200

