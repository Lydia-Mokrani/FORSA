# MS5 — Notifications & Passerelle Telegram (Django)

Microservice de notifications asynchrones (bot Telegram singleton + envoi d'e-mails transactionnels) pour la plateforme **FORSA** (module WAMS, Université de Boumerdès).

## Stack technique
- **Framework** : Python 3.12 + Django 5.2
- **Bus d'événements** : RabbitMQ (`pika`) — consommation sur `q.ms5-notifications.*` et publication `telegram.contact.received` / `telegram.contact.rejected`
- **Service Discovery** : Consul (enregistrement interne sans exposition Traefik)
- **Serveur WSGI** : Gunicorn (`--workers 1` pour garantir l'unicité du poller Telegram)

## Commandes utiles

```bash
python manage.py start_consumer
python manage.py test
```
