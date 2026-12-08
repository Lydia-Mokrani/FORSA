"""Expéditeurs e-mail MS5 : SMTP (prod) et journalisation masquée (dev)."""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from django.conf import settings

from notifications.email_templates import render_email
from ops.masking import mask_email

logger = logging.getLogger(__name__)


class LogMaskedEmailSender:
    def send(
        self,
        *,
        to: str,
        template: str,
        code: str | None = None,
        delay_hours: int | None = None,
        data: dict | None = None,
        locale: str = "fr",
    ) -> bool:
        merged = dict(data or {})
        if code is not None:
            merged.setdefault("code", code)
        if delay_hours is not None:
            merged.setdefault("delayHours", delay_hours)
        rendered = render_email(template, merged, locale)
        logger.info(
            "[EMAIL] to=%s template=%s subject=%s",
            mask_email(to),
            template,
            rendered.subject,
        )
        return True


class SmtpEmailSender:
    def __init__(self) -> None:
        self.fallback = None
        if not settings.SMTP_HOST:
            if not settings.DEBUG:
                raise RuntimeError("SMTP_HOST est requis en production pour SmtpEmailSender.")
            self.fallback = LogMaskedEmailSender()

    def send(
        self,
        *,
        to: str,
        template: str,
        code: str | None = None,
        delay_hours: int | None = None,
        data: dict | None = None,
        locale: str = "fr",
    ) -> bool:
        if self.fallback is not None:
            return self.fallback.send(
                to=to,
                template=template,
                code=code,
                delay_hours=delay_hours,
                data=data,
                locale=locale,
            )

        merged = dict(data or {})
        if code is not None:
            merged.setdefault("code", code)
        if delay_hours is not None:
            merged.setdefault("delayHours", delay_hours)
        rendered = render_email(template, merged, locale)

        msg = EmailMessage()
        msg["Subject"] = rendered.subject
        msg["From"] = settings.MAIL_FROM
        msg["To"] = to
        msg.set_content(rendered.text)
        msg.add_alternative(rendered.html, subtype="html")

        try:
            if settings.SMTP_PORT == 465:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
                    if settings.SMTP_USER and settings.SMTP_PASS:
                        smtp.login(settings.SMTP_USER, settings.SMTP_PASS)
                    smtp.send_message(msg)
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
                    smtp.starttls()
                    if settings.SMTP_USER and settings.SMTP_PASS:
                        smtp.login(settings.SMTP_USER, settings.SMTP_PASS)
                    smtp.send_message(msg)
            logger.info("[EmailSender:SMTP] Email envoyé (template=%s) à %s", template, mask_email(to))
            return True
        except Exception as exc:  # noqa: BLE001
            logger.error("[EmailSender:SMTP] Erreur envoi à %s: %s", mask_email(to), exc)
            return False


def create_email_sender():
    if settings.EMAIL_DRIVER == "smtp":
        return SmtpEmailSender()
    return LogMaskedEmailSender()
