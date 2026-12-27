from django.contrib.gis.db import models

class Employee(models.Model):
    ROLE_CHOICES = (
        ('Admin', 'Admin'),
        ('Conductor', 'Conductor'),
    )
    emp_id = models.CharField(max_length=50, primary_key=True)
    name = models.CharField(max_length=255)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES)
    contact = models.CharField(max_length=50)
    # Nullable PBKDF2 hash used for Admin login; Conductors remain passwordless (null).
    password = models.CharField(max_length=128, null=True, blank=True)

class Bus(models.Model):
    bus_id = models.CharField(max_length=50, primary_key=True)
    registration_number = models.CharField(max_length=50)
    capacity_total = models.IntegerField()

class Stop(models.Model):
    stop_id = models.CharField(max_length=50, primary_key=True)
    stop_name = models.CharField(max_length=255)
    gps_location = models.PointField()

class Route(models.Model):
    route_id = models.CharField(max_length=50, primary_key=True)
    route_name = models.CharField(max_length=255)

class RouteStop(models.Model):
    route = models.ForeignKey(Route, on_delete=models.CASCADE, related_name='route_stops')
    stop = models.ForeignKey(Stop, on_delete=models.CASCADE)
    sequence = models.IntegerField()
    distance_km = models.FloatField()

class FareRule(models.Model):
    route = models.ForeignKey(Route, on_delete=models.CASCADE, related_name='fare_rules')
    base_fare = models.DecimalField(max_digits=10, decimal_places=2)
    per_km_rate = models.DecimalField(max_digits=10, decimal_places=2)
    discount_percentage = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)

class Shift(models.Model):
    STATUS_CHOICES = (
        ('Active', 'Active'),
        ('Completed', 'Completed'),
    )
    shift_id = models.CharField(max_length=50, primary_key=True)
    emp = models.ForeignKey(Employee, on_delete=models.CASCADE)
    bus = models.ForeignKey(Bus, on_delete=models.CASCADE)
    route = models.ForeignKey(Route, on_delete=models.CASCADE)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES)

class Ticket(models.Model):
    PAYMENT_CHOICES = (
        ('CASH', 'Cash'),
        ('UPI', 'UPI'),
    )
    ticket_id = models.CharField(max_length=50, primary_key=True)
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE)
    source_stop = models.ForeignKey(Stop, related_name='tickets_from', on_delete=models.CASCADE)
    dest_stop = models.ForeignKey(Stop, related_name='tickets_to', on_delete=models.CASCADE)
    passenger_count = models.IntegerField()
    total_fare = models.DecimalField(max_digits=10, decimal_places=2)
    payment_method = models.CharField(max_length=10, choices=PAYMENT_CHOICES, default='CASH')
    timestamp = models.DateTimeField()

class Incident(models.Model):
    SEVERITY_CHOICES = (
        ('SOS', 'Emergency SOS'),
        ('WARNING', 'Warning'),
        ('INFO', 'Info'),
    )
    STATUS_CHOICES = (
        ('OPEN', 'Open'),
        ('ACKNOWLEDGED', 'Acknowledged'),
        ('RESOLVED', 'Resolved'),
    )
    incident_id = models.CharField(max_length=50, primary_key=True)
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE, related_name='incidents')
    severity = models.CharField(max_length=20, choices=SEVERITY_CHOICES)
    message = models.TextField()
    location = models.PointField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='OPEN')
    timestamp = models.DateTimeField()
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        Employee,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='resolved_incidents',
    )

class BusLocation(models.Model):
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE)
    current_location = models.PointField()
    speed = models.FloatField()
    timestamp = models.DateTimeField()


class RouteSegmentTravelTime(models.Model):
    """Short-lived operational road travel-time cache (ToS: never feed into ML training)."""
    SOURCE_CHOICES = (
        ('mappls_world_car', 'Mappls World Car'),
        ('kinematic', 'Kinematic Fallback'),
    )
    from_stop = models.ForeignKey(Stop, on_delete=models.CASCADE, related_name='outgoing_segment_etas')
    to_stop = models.ForeignKey(Stop, on_delete=models.CASCADE, related_name='incoming_segment_etas')
    duration_seconds = models.PositiveIntegerField()
    typical_duration_seconds = models.IntegerField(null=True, blank=True)
    traffic_basis = models.CharField(max_length=32, default='estimated', blank=True)
    route_congestion_ratio = models.FloatField(null=True, blank=True)
    distance_km = models.FloatField(default=0.0)
    source = models.CharField(max_length=32, choices=SOURCE_CHOICES, default='kinematic')
    fetched_at = models.DateTimeField()
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['from_stop', 'to_stop'], name='uniq_segment_from_to_stop'),
        ]


class ExternalApiUsage(models.Model):
    """Atomic daily call counter per external routing provider."""
    provider = models.CharField(max_length=32)
    usage_date = models.DateField()
    request_count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['provider', 'usage_date'], name='uniq_provider_usage_date'),
        ]
