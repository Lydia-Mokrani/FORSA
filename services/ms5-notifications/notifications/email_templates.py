"""Templates d'e-mails transactionnels FORSA (FR et AR)."""
from __future__ import annotations

from dataclasses import dataclass

VALID_TEMPLATES = {"verify", "recovery", "phone-changed", "phone-change-pending"}


@dataclass
class RenderedEmail:
    subject: str
    text: str
    html: str


def render_email(
    template: str, data: dict | None = None, locale: str = "fr"
) -> RenderedEmail:
    payload = data or {}
    is_ar = (locale or "fr").startswith("ar")

    if template == "verify":
        code = str(payload.get("code") or "")
        if is_ar:
            return RenderedEmail(
                subject="فرصة (FORSA) — تأكيد بريدك الإلكتروني",
                text=(
                    f"مرحبا بك،\n\nرمز تأكيد بريدك الإلكتروني هو: {code}\n"
                    "هذا الرمز صالح لمدة 10 دقائق.\nلا تشارك هذا الرمز مع أي شخص."
                ),
                html=(
                    '<div style="font-family: Arial, sans-serif; max-width: 600px; '
                    'margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">'
                    '<h2 style="color: #0d9488;">FORSA — تأكيد بريدك الإلكتروني</h2>'
                    "<p>مرحباً بك في منصة FORSA،</p><p>رمز التأكيد الخاص بك هو:</p>"
                    '<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; '
                    "text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; "
                    f'color: #111827; margin: 20px 0;">{code}</div>'
                    '<p style="color: #6b7280; font-size: 14px;">'
                    "⏱️ هذا الرمز صالح لمدة 10 دقائق. لا تشارك هذا الرمز مع أي شخص.</p></div>"
                ),
            )
        return RenderedEmail(
            subject="FORSA — Vérification de votre adresse e-mail",
            text=(
                f"Bonjour,\n\nVotre code de vérification FORSA est : {code}\n\n"
                "Ce code est valable 10 minutes.\nNe partagez jamais ce code."
            ),
            html=(
                '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">'
                '<h2 style="color: #0d9488;">FORSA — Vérification de votre compte</h2>'
                "<p>Bonjour,</p>"
                "<p>Voici votre code de vérification pour confirmer votre adresse e-mail sur FORSA :</p>"
                '<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; '
                "text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; "
                f'color: #111827; margin: 20px 0;">{code}</div>'
                '<p style="color: #6b7280; font-size: 14px;">'
                "⏱️ Ce code est valable pendant 10 minutes. Ne partagez jamais ce code.</p></div>"
            ),
        )

    if template == "recovery":
        code = str(payload.get("code") or "")
        if is_ar:
            return RenderedEmail(
                subject="فرصة (FORSA) — استعادة الحساب",
                text=(
                    f"مرحبا،\n\nتم طلب استعادة حسابك على FORSA.\nرمز الاستعادة هو: {code}\n"
                    "هذا الرمز صالح لمدة 15 دقيقة."
                ),
                html=(
                    '<div style="font-family: Arial, sans-serif; max-width: 600px; '
                    'margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">'
                    '<h2 style="color: #0d9488;">FORSA — استعادة حسابك</h2>'
                    "<p>مرحباً،</p>"
                    '<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; '
                    "text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; "
                    f'color: #111827; margin: 20px 0;">{code}</div></div>'
                ),
            )
        return RenderedEmail(
            subject="FORSA — Récupération de votre compte",
            text=(
                f"Bonjour,\n\nVotre code de récupération FORSA est : {code}\n\n"
                "Ce code est valable 15 minutes.\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail."
            ),
            html=(
                '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">'
                '<h2 style="color: #0d9488;">FORSA — Récupération de votre compte</h2>'
                "<p>Bonjour,</p>"
                "<p>Une demande de récupération de compte a été demandée. Utilisez le code ci-dessous :</p>"
                '<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; '
                "text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; "
                f'color: #111827; margin: 20px 0;">{code}</div>'
                '<p style="color: #6b7280; font-size: 14px;">'
                "⏱️ Ce code est valable pendant 15 minutes.</p></div>"
            ),
        )

    if template == "phone-changed":
        if is_ar:
            return RenderedEmail(
                subject="فرصة (FORSA) — تم تغيير رقم الهاتف بنجاح",
                text="مرحبا،\n\nتم تحديث رقم الهاتف المرتبط بحسابك على FORSA بنجاح.",
                html=(
                    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">'
                    '<h2 style="color: #0d9488;">FORSA — تم تغيير رقم الهاتف</h2>'
                    "<p>تم تحديث رقم الهاتف المرتبط بحسابك بنجاح.</p></div>"
                ),
            )
        return RenderedEmail(
            subject="FORSA — Numéro de téléphone mis à jour",
            text="Bonjour,\n\nLe numéro de téléphone associé à votre compte FORSA a été mis à jour avec succès.",
            html=(
                '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">'
                '<h2 style="color: #0d9488;">FORSA — Numéro de téléphone mis à jour</h2>'
                "<p>Bonjour,</p><p>Le numéro de téléphone lié à votre compte FORSA a bien été mis à jour.</p></div>"
            ),
        )

    if template == "phone-change-pending":
        delay = payload.get("delayHours") or 24
        if is_ar:
            return RenderedEmail(
                subject="فرصة (FORSA) — طلب تغيير رقم هاتف المتجر قيد الانتظار",
                text=f"سيتم تفعيل الرقم الجديد بعد انقضاء {delay} ساعة.",
                html=(
                    '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">'
                    f"<p>سيصبح الرقم الجديد نشطاً بعد {delay} ساعة.</p></div>"
                ),
            )
        return RenderedEmail(
            subject="FORSA — Changement de numéro de téléphone en attente (Sécurité boutique)",
            text=f"Bonjour,\n\nPar mesure de sécurité, le nouveau numéro deviendra actif dans {delay} heures.",
            html=(
                '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">'
                '<h2 style="color: #0d9488;">FORSA — Sécurité Commerçant</h2>'
                f"<p>Le nouveau numéro sera activé dans <strong>{delay} heures</strong>.</p></div>"
            ),
        )

    raise ValueError(f"Unknown email template: {template}")
