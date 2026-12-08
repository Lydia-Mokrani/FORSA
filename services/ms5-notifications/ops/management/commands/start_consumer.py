"""Commande Django personnalisée pour lancer les consommateurs RabbitMQ de MS5 (pika)."""
import threading

from django.core.management.base import BaseCommand

from notifications import telegram
from notifications.email_consumer import run as run_email_consumer


class Command(BaseCommand):
    help = "Lance les consommateurs RabbitMQ (pika) et le bot Telegram de MS5"

    def handle(self, *args, **options) -> None:
        self.stdout.write("Démarrage des consommateurs RabbitMQ MS5 (en attente de messages)...")
        threads = [
            threading.Thread(target=telegram.run_challenge_consumer, name="consumer-challenge", daemon=True),
            threading.Thread(target=telegram.run_otp_consumer, name="consumer-otp", daemon=True),
            threading.Thread(target=telegram.run_message_consumer, name="consumer-message", daemon=True),
            threading.Thread(target=run_email_consumer, name="consumer-email", daemon=True),
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
