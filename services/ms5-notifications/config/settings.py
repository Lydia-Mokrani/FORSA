"""Configuration Django de MS5 — Notifications & passerelle Telegram."""
from __future__ import annotations

import os
import sys
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")
load_dotenv(BASE_DIR.parent.parent / ".env")


def env(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    return value if value not in (None, "") else default


def env_bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    try:
        return int(env(name, str(default)) or default)
    except (TypeError, ValueError):
        return default


DJANGO_ENV = env("DJANGO_ENV", env("NODE_ENV", "development"))
IS_TEST = "test" in sys.argv or DJANGO_ENV == "test"
DEBUG = DJANGO_ENV != "production"

SECRET_KEY = env("SECRET_KEY", "forsa-ms5-django-dev-secret-change-me")
ALLOWED_HOSTS = ["*"]

INSTALLED_APPS = ["ops", "notifications"]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES: list = []

# MS5 est un worker stateless sans base de données métier propre.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

# ─── Bot Telegram ───────────────────────────────────────────────────────────────
TELEGRAM_BOT_TOKEN = env("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_BOT_USERNAME = env("TELEGRAM_BOT_USERNAME", "forsa_auth_bot")
OTP_TTL_SECONDS = env_int("OTP_TTL_SECONDS", 300)
MAX_PENDING_CHALLENGES = env_int("MAX_PENDING_CHALLENGES", 10000)

# ─── E-mail ─────────────────────────────────────────────────────────────────────
EMAIL_DRIVER = env("EMAIL_DRIVER", "smtp" if not DEBUG else "log-masked")
SMTP_HOST = env("SMTP_HOST", "")
SMTP_PORT = env_int("SMTP_PORT", 587)
SMTP_USER = env("SMTP_USER", "")
SMTP_PASS = env("SMTP_PASS", "")
MAIL_FROM = env("MAIL_FROM", "FORSA <no-reply@forsa.dz>")
EMAIL_VERIFY_TTL_SECONDS = env_int("EMAIL_VERIFY_TTL_SECONDS", 600)
EMAIL_RECOVERY_TTL_SECONDS = env_int("EMAIL_RECOVERY_TTL_SECONDS", 900)

# ─── Bus d'événements ───────────────────────────────────────────────────────────
_raw_driver = env("EVENT_BUS_DRIVER")
if IS_TEST:
    EVENT_BUS_DRIVER = "memory"
elif _raw_driver:
    EVENT_BUS_DRIVER = _raw_driver.lower()
elif env("RABBITMQ_ENABLED") is not None:
    EVENT_BUS_DRIVER = "rabbitmq" if env_bool("RABBITMQ_ENABLED", True) else "memory"
else:
    EVENT_BUS_DRIVER = "rabbitmq"

if not IS_TEST and not DEBUG and EVENT_BUS_DRIVER == "memory":
    EVENT_BUS_DRIVER = "rabbitmq"

RABBITMQ_URL = env("RABBITMQ_URL", "amqp://forsa_user:forsa_password@localhost:5672")
RABBITMQ_EXCHANGE = env("RABBITMQ_EXCHANGE", "forsa.events")
RABBITMQ_MAX_RETRIES = env_int("RABBITMQ_MAX_RETRIES", 3)

# ─── Découverte de service ──────────────────────────────────────────────────────
CONSUL_ENABLED = env_bool("CONSUL_ENABLED", (not IS_TEST) and bool(env("CONSUL_HOST")))
CONSUL_HOST = env("CONSUL_HOST", "127.0.0.1")
CONSUL_PORT = env_int("CONSUL_PORT", 8500)
SERVICE_HOST = env("SERVICE_HOST", "127.0.0.1")
SERVICE_PORT = env_int("SERVICE_PORT", env_int("PORT", 3005))
INSTANCE_ID = env("INSTANCE_ID", "ms5-notifications-1")

if not DEBUG and not IS_TEST:
    if not TELEGRAM_BOT_TOKEN:
        raise RuntimeError("[MS5-Env] TELEGRAM_BOT_TOKEN est obligatoire en production.")
    if not env("TELEGRAM_BOT_USERNAME"):
        raise RuntimeError("[MS5-Env] TELEGRAM_BOT_USERNAME est obligatoire en production.")
    if EMAIL_DRIVER == "smtp" and not (SMTP_HOST and SMTP_USER and SMTP_PASS):
        raise RuntimeError(
            "[MS5-Env] SMTP_HOST, SMTP_USER et SMTP_PASS sont obligatoires en production."
        )

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {"format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s"},
    },
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "standard"},
    },
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO").upper()},
}
