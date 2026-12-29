from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed
from .models import Employee


class EmployeeJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        """
        Overrides the default behavior to search the TRIXUL Employee table
        instead of the default Django auth.User table.
        """
        user_id = validated_token.get('user_id') or validated_token.get('emp_id')
        if not user_id:
            raise AuthenticationFailed(
                'Token contained no recognizable user identification',
                code='token_no_user_id',
            )

        try:
            user = Employee.objects.get(emp_id=user_id)
        except Employee.DoesNotExist:
            raise AuthenticationFailed('Employee not found in database', code='user_not_found')

        if not getattr(user, 'is_active', True):
            raise AuthenticationFailed('Employee account is inactive', code='user_inactive')

        # DRF requires the user object to have this property to pass permissions
        user.is_authenticated = True
        return user
