"""Routage HTTP de MS5 (service worker : /health uniquement)."""
from django.urls import path

from ops.views import HealthView

urlpatterns = [
    path("health", HealthView.as_view(), name="health"),
]
