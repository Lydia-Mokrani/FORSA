"""Masquage des données personnelles dans les logs (e-mail, téléphone)."""
from __future__ import annotations


def mask_phone(phone: str | None) -> str:
    if not phone:
        return "***"
    return phone[:4] + "*" * max(0, len(phone) - 6) + phone[-2:]


def mask_email(email: str | None) -> str:
    if not email or "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) >= 2 else local[:1]
    return f"{prefix}***@{domain}"
