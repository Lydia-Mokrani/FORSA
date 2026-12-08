# MS2 (Django) <-> MS3 — Smoke test bout-en-bout (RabbitMQ réel)

**Date :** 08/12/2026 · **Broker :** RabbitMQ 3.13 (Docker, `forsa` / `forsa_password`)
**MS2 :** Django `b717b75` (`services/ms2-catalogue-django`, SQLite local, port 3002)
**MS3 :** `feat/ms3-event-contract` (port 3003, `RABBITMQ_URL=amqp://forsa:forsa_password@localhost:5672`, `MS2_URL=http://localhost:3002`)
**Script :** `%TEMP%\opencode\smoke-ms2-ms3.cjs` (Node, `amqplib` + `fetch`, JWT RS256 local)

## Scénario exécuté

1. **Réserve via MS3** (offre A, stock 5) : création qty=2, puis qty=1, accept de la 1ʳᵉ.
2. **Suspension** : publication `merchant.suspended {shopId, merchantId, userId, reason, suspendedAt}` → MS2 cache l’offre → `offer.hidden` → MS3 annule + libère.
3. **Redélivrance** : 2ᵉ `merchant.suspended` → aucun double release.
4. **Expiration** (offre B, boutique séparée) : 1 PENDING + 1 ACCEPTED, publication `offer.expired {offerId, merchantId, shopId}` → MS3 n’annule que la PENDING.

## Résultats (23 PASS / 1 FAIL de sémantique)

| # | Contrôle | Résultat |
|---|---|---|
| 1 | MS3 `/health` UP | ✅ |
| 2 | MS2 `/health` 200, DB + RabbitMQ connected | ✅ |
| 3 | `GET /internal/offers/:id` lisible, `ACTIVE`, prix 500 | ✅ |
| 4 | Création MS3 201 (qty=2) | ✅ |
| 5 | Prix serveur prioritaire : client envoie 999 → total = 1000 | ✅ |
| 6 | `pickupEnd == expiresAt` MS2 (pas de fallback 120 min) | ✅ |
| 7 | Stock 5 → 3 après reserve qty=2 | ✅ |
| 8 | `reservedQuantity = 2` | ✅ |
| 9 | Accept commerçant → 204, statut ACCEPTED | ✅ |
| 10 | 2ᵉ réservation PENDING, stock 3 → 2, reserved = 3 | ✅ |
| 11 | MS2 cache l’offre A après `merchant.suspended` | ✅ `HIDDEN` |
| 12 | Réservation ACCEPTED annulée | ✅ |
| 13 | Réservation PENDING annulée | ✅ (raison ci-dessous) |
| 14 | Stock restauré : qty=5, reserved=0 (release appelé) | ✅ |
| 15 | Redélivrance `merchant.suspended` : pas de double release | ✅ qty toujours 5 |
| 16 | Offre B créée/réservée (PENDING + ACCEPTED), stock 5 → 3 | ✅ |
| 17 | `offer.expired` → PENDING annulée `OFFER_EXPIRED` | ✅ |
| 18 | `offer.expired` → ACCEPTED **non** annulée | ✅ reste `ACCEPTED` |
| 19 | Stock B final : qty=4, reserved=1 (seule la PENDING libérée) | ✅ |

### Le seul FAIL : raison d’annulation de la PENDING

Le script attendait `cancelReason=OFFER_WITHDRAWN` pour la réservation PENDING de l’offre A. En réel, elle vaut **`MERCHANT_SUSPENDED`** :

- MS3 consomme `merchant.suspended` sur **deux** queues : `ms3.shop.events` (annule les `PENDING` avec `MERCHANT_SUSPENDED`) et `ms3.offer.events` (via `offer.hidden` de MS2, annule `PENDING+ACCEPTED` avec `OFFER_WITHDRAWN`).
- Les deux messages arrivent presque en même temps ; la transition gagnante pour la PENDING est celle du consumer suspension (`updateMany` conditionnel sur le statut courant), donc `MERCHANT_SUSPENDED`.
- **Aucun impact fonctionnel** : réservation bien annulée, stock bien libéré (qty=5, reserved=0), pas de double release. C’est uniquement la raison historisée qui dépend de l’ordre d’arrivée des deux events.

**Décision à prendre (équipe) :** garder ce comportement (deux sources de vérité) ou dédupliquer — par ex. MS3 ne cancel `PENDING` que sur `offer.hidden` et ignore `merchant.suspended` pour les offres déjà cachées, ou inversement. Dans les deux cas le résultat métier est identique ; seul le `reason` change. À trancher avec Doua/MS4 avant le rapport.

## Preuves

- Logs MS3 : `reservation.created/accepted/cancelled` publiés sur `forsa.events` (eventIds déterministes), consumers `ms3.shop.events` + `ms3.offer.events` actifs.
- Logs MS2 consumers : queues `ms2.merchant.events, ms2.shop.events, ms2.offer.verified, ms2.reservation.events` actives ; publisher connecté.
- RabbitMQ management UI : http://localhost:15672 (queues à 0 message après traitement).

## Rejouer le test

```powershell
# 1) RabbitMQ réel
docker run -d --name forsa-smoke-rabbit -p 5672:5672 -p 15672:15672 `
  -e RABBITMQ_DEFAULT_USER=forsa -e RABBITMQ_DEFAULT_PASS=forsa_password `
  rabbitmq:3.13-management-alpine

# 2) MS2 Django (SQLite) — worktree origin/feature/ms2-catalogue
cd services/ms2-catalogue-django   # .env : DATABASE_URL=sqlite:///db.sqlite3, RABBITMQ_URL=amqp://forsa:forsa_password@localhost:5672, CONSUL_ENABLED=false
python -m venv .venv; .venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python manage.py migrate --run-syncdb
.venv\Scripts\python smoke_seed.py
.venv\Scripts\python manage.py runserver 127.0.0.1:3002 --noreload   # terminal 1
.venv\Scripts\python manage.py run_consumers                         # terminal 2

# 3) MS3 sur le même broker
cd services/ms3-reservations
$env:RABBITMQ_URL='amqp://forsa:forsa_password@localhost:5672'; $env:MS2_URL='http://localhost:3002'; npm run dev

# 4) Scénario
node $env:TEMP\opencode\smoke-ms2-ms3.cjs
```
