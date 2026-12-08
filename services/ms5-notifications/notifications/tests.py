"""Tests unitaires et d'intégration pour MS5 (Telegram Bot, Email Consumer, /health)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from django.test import Client, TestCase

from notifications import telegram
from notifications.email_consumer import handle_email_send
from ops.events import bus


class Ms5NotificationsTests(TestCase):
    def setUp(self) -> None:
        telegram.pending_challenges.clear()
        telegram.chat_to_challenge.clear()

    def test_health_endpoint(self) -> None:
        res = Client().get("/health")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["service"], "ms5-notifications")
        self.assertEqual(body["status"], "UP")

    def test_telegram_challenge_start_contact_received_and_rejected(self) -> None:
        received_events: list[dict] = []
        rejected_events: list[dict] = []
        bus.subscribe_memory(["telegram.contact.received"], lambda e: received_events.append(e))
        bus.subscribe_memory(["telegram.contact.rejected"], lambda e: rejected_events.append(e))

        nonce = "abc123nonce"
        nonce_hash = telegram.hash_string(nonce)
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()

        telegram.handle_challenge_created(
            {
                "payload": {
                    "challengeId": "ch-1",
                    "nonceHash": nonce_hash,
                    "phone": "+213550123456",
                    "expiresAt": expires_at,
                }
            }
        )

        with patch("notifications.telegram.send_telegram_message") as mock_send:
            telegram.handle_telegram_update(
                {
                    "message": {
                        "chat": {"id": 42},
                        "from": {"id": 42},
                        "text": f"/start {nonce}",
                    }
                }
            )
            self.assertTrue(mock_send.called)

            # 1. Mauvais numéro -> telegram.contact.rejected
            telegram.handle_telegram_update(
                {
                    "message": {
                        "chat": {"id": 42},
                        "from": {"id": 42},
                        "contact": {"phone_number": "0661000000", "user_id": 42},
                    }
                }
            )
            self.assertEqual(len(rejected_events), 1)
            self.assertEqual(rejected_events[0]["payload"]["reason"], "PHONE_MISMATCH")

            # 2. Ré-associer et partager le bon numéro -> telegram.contact.received
            telegram.handle_telegram_update(
                {
                    "message": {
                        "chat": {"id": 42},
                        "from": {"id": 42},
                        "text": f"/start {nonce}",
                    }
                }
            )
            telegram.handle_telegram_update(
                {
                    "message": {
                        "chat": {"id": 42},
                        "from": {"id": 42},
                        "contact": {"phone_number": "+213550123456", "user_id": 42},
                    }
                }
            )
            self.assertEqual(len(received_events), 1)
            self.assertEqual(received_events[0]["payload"]["challengeId"], "ch-1")

    def test_email_consumer_valid_and_invalid_template(self) -> None:
        handle_email_send(
            {
                "eventId": "evt-test-1",
                "occurredAt": datetime.now(timezone.utc).isoformat(),
                "payload": {
                    "to": "client@forsa.dz",
                    "template": "verify",
                    "code": "123456",
                },
            }
        )
        with self.assertRaises(ValueError):
            handle_email_send(
                {
                    "eventId": "evt-test-2",
                    "payload": {"to": "client@forsa.dz", "template": "unknown-tpl"},
                }
            )
