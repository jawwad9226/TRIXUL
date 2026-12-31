import os
from datetime import timedelta
from pathlib import Path
from django.core.exceptions import ImproperlyConfigured
import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from Backend/.env regardless of working directory
load_dotenv(BASE_DIR / '.env')

# ============================================================
# SECURITY — All secrets loaded from environment variables
# ============================================================
# Development: True | Production: False
# Set DEBUG=False in your .env file for production.
DEBUG = os.environ.get('DEBUG', 'False').lower() == 'true'

SECRET_KEY = os.environ.get('SECRET_KEY', '').strip()
if not SECRET_KEY or SECRET_KEY.startswith('django-insecure-'):
    if DEBUG:
        SECRET_KEY = SECRET_KEY or 'django-insecure-local-dev-only'
    else:
        raise ImproperlyConfigured(
            'SECRET_KEY must be set to a non-insecure value when DEBUG is False.'
        )

_DEFAULT_DEV_ORIGINS = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8081',
    'http://127.0.0.1:8081',
]

ALLOWED_HOSTS = [h.strip() for h in os.environ.get('ALLOWED_HOSTS', '*').split(',') if h.strip()]
CSRF_TRUSTED_ORIGINS = [
    o.strip().rstrip('/') for o in os.environ.get('CSRF_TRUSTED_ORIGINS', '').split(',') if o.strip()
]
if DEBUG and not CSRF_TRUSTED_ORIGINS:
    CSRF_TRUSTED_ORIGINS = list(_DEFAULT_DEV_ORIGINS)
CORS_ALLOWED_ORIGINS = [
    o.strip().rstrip('/') for o in os.environ.get('CORS_ALLOWED_ORIGINS', '').split(',') if o.strip()
]
if DEBUG and not CORS_ALLOWED_ORIGINS:
    CORS_ALLOWED_ORIGINS = list(_DEFAULT_DEV_ORIGINS)
CORS_ALLOW_ALL_ORIGINS = os.environ.get('CORS_ALLOW_ALL_ORIGINS', 'False').lower() == 'true'
CORS_ALLOW_CREDENTIALS = True
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_SAMESITE = 'Lax' if DEBUG else 'None'
CSRF_COOKIE_SAMESITE = 'Lax' if DEBUG else 'None'

# ============================================================
# INSTALLED APPS
# ============================================================
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django.contrib.gis',
    'rest_framework',
    'rest_framework_simplejwt',
    'corsheaders',
    'core',
]

# ============================================================
# MIDDLEWARE
# ============================================================
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'core.wsgi.application'

# ============================================================
# DATABASE — All credentials from .env
# ============================================================
if os.environ.get('DATABASE_URL'):
    DATABASES = {
        'default': dj_database_url.config(
            default=os.environ['DATABASE_URL'],
            engine='django.contrib.gis.db.backends.postgis',
            conn_max_age=0,
            ssl_require=True,
        )
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.contrib.gis.db.backends.postgis',
            'NAME': os.environ.get('DB_NAME', 'trixul_db'),
            'USER': os.environ.get('DB_USER', 'trixul_admin'),
            'PASSWORD': os.environ.get('DB_PASSWORD', ''),
            'HOST': os.environ.get('DB_HOST', 'localhost'),
            'PORT': os.environ.get('DB_PORT', '5432'),
        }
    }

# ============================================================
# CACHE — Redis in production, local memory as dev fallback
# ============================================================
CACHE_BACKEND = os.environ.get(
    'CACHE_BACKEND',
    'django.core.cache.backends.locmem.LocMemCache'  # Safe fallback (no Redis needed locally)
)
CACHE_URL = os.environ.get('CACHE_URL', 'redis://127.0.0.1:6379/1')

if CACHE_BACKEND == 'django.core.cache.backends.redis.RedisCache':
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.redis.RedisCache',
            'LOCATION': CACHE_URL,
        }
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
            'LOCATION': 'trixul-local',
        }
    }

# ============================================================
# LOCALIZATION
# ============================================================
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# ============================================================
# REST FRAMEWORK & JWT
# ============================================================
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'core.authentication.EmployeeJWTAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'admin_login': os.environ.get('ADMIN_LOGIN_THROTTLE_RATE', '10/min'),
    },
}

SIMPLE_JWT = {
    # 12-hour operational shift token duration
    'ACCESS_TOKEN_LIFETIME': timedelta(hours=12),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': True,
    # Use emp_id as the token identity field
    'USER_ID_FIELD': 'emp_id',
    'USER_ID_CLAIM': 'emp_id',
}

# ============================================================
# STAGE 5.1 — Unified ETA & Segment-Cached Mappls World Adapter
# ============================================================
MAPPLS_WORLD_API_KEY = os.environ.get('MAPPLS_WORLD_API_KEY', '')
MAPPLS_WORLD_BASE_URL = os.environ.get('MAPPLS_WORLD_BASE_URL', 'https://api.mappls.world/v1')
MAPPLS_ETA_ENABLED = os.environ.get('MAPPLS_ETA_ENABLED', 'False').lower() == 'true'
MAPPLS_WORLD_PROFILE = os.environ.get('MAPPLS_WORLD_PROFILE', 'car')
MAPPLS_SEGMENT_CACHE_TTL_SECONDS = int(os.environ.get('MAPPLS_SEGMENT_CACHE_TTL_SECONDS', '900'))
MAPPLS_MAX_STALE_SECONDS = int(os.environ.get('MAPPLS_MAX_STALE_SECONDS', '21600'))
MAPPLS_DAILY_BUDGET = int(os.environ.get('MAPPLS_DAILY_BUDGET', '1000'))
# X-RateLimit-Remaining tracks the 60 req/min window (verified live: 59 after 1 call); guard against 429 bursts.
MAPPLS_MIN_REMAINING_QUOTA = int(os.environ.get('MAPPLS_MIN_REMAINING_QUOTA', '5'))
MAPPLS_TIMEOUT_SECONDS = float(os.environ.get('MAPPLS_TIMEOUT_SECONDS', '2.5'))
ETA_BUS_SPEED_FACTOR = float(os.environ.get('ETA_BUS_SPEED_FACTOR', '1.15'))
ETA_BASE_DWELL_SECONDS = int(os.environ.get('ETA_BASE_DWELL_SECONDS', '60'))
ETA_FALLBACK_SPEED_KMH = float(os.environ.get('ETA_FALLBACK_SPEED_KMH', '35.0'))
