from rest_framework.permissions import BasePermission


class IsAdminEmployee(BasePermission):
    """Allows access only to authenticated Employee records with role == 'Admin'."""

    message = "Admin role required to perform this action."

    def has_permission(self, request, view):
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) == "Admin"
        )


class IsConductorOrAdmin(BasePermission):
    """Allows access to authenticated Conductors and Admins."""

    message = "Authenticated Conductor or Admin role required."

    def has_permission(self, request, view):
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) in ("Conductor", "Admin")
        )
