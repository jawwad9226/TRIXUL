import getpass
import os

from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError

from core.models import Employee

MIN_PASSWORD_LENGTH = 12


class Command(BaseCommand):
    help = "Idempotently provision or update a password-protected Admin Employee."

    def add_arguments(self, parser):
        parser.add_argument("--name", default="Depot Manager", help="Display name for Admin account.")
        parser.add_argument("--contact", default="0000000000", help="Contact number for Admin account.")

    def handle(self, *args, **options):
        emp_id = (os.environ.get("TRIXUL_ADMIN_EMP_ID") or "").strip()
        if not emp_id:
            emp_id = input("Admin Employee ID: ").strip()
        if not emp_id:
            raise CommandError("Admin Employee ID cannot be empty.")

        password = os.environ.get("TRIXUL_ADMIN_PASSWORD")
        if password is None:
            password = getpass.getpass("Admin Password (min 12 chars): ")
        if len(password) < MIN_PASSWORD_LENGTH:
            raise CommandError(f"Admin password must be at least {MIN_PASSWORD_LENGTH} characters.")

        existing = Employee.objects.filter(emp_id=emp_id).first()
        if existing and existing.role != "Admin":
            raise CommandError(
                f"Employee '{emp_id}' already exists with non-Admin role '{existing.role}'."
            )

        hashed_password = make_password(password)
        if existing:
            existing.password = hashed_password
            existing.save(update_fields=["password"])
            self.stdout.write(self.style.SUCCESS(f"Updated password for Admin '{emp_id}'."))
        else:
            Employee.objects.create(
                emp_id=emp_id,
                name=options["name"],
                role="Admin",
                contact=options["contact"],
                password=hashed_password,
            )
            self.stdout.write(self.style.SUCCESS(f"Created Admin '{emp_id}'."))
