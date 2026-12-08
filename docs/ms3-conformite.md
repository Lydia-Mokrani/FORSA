# MS3 — Matrice de conformité au cahier des charges

**Périmètre :** MS3 Reservations (back-end, front, livrables, intégration).
**Référence :** *FORSA — Team Technical Plan v1 (19/11/2026)*, §5.3 + §4, §6, §7, §8, §9, §11, §12.
**Branche auditée :** `feat/ms3-event-contract` (PR #6) · **Date :** 08/12/2026.

## Légende

| Symbole | Sens |
|---|---|
| ✅ | Conforme, preuve dans le code |
| 🟡 | Partiel / à compléter |
| ❌ | Manquant |
| ⛔ | Bloqué par un autre service (hors périmètre MS3) |

---

## 1. Synthèse

| Bloc | Score | Commentaire |
|---|---:|---|
| Back-end §5.3 | **~92 %** | Cycle de vie complet, events, jobs, suspension. 2 points partiels (historique client dans la liste, seuil no-show à figer). |
| Front MS3 §5.3 | **~80 %** | Toutes les pages/actions existent ; adresse non persistée, validation front sans zod. |
| Livrables §4 | **~85 %** | Code, schéma, openapi, Docker, compose, env, seed, Postman, README. Reste : section rapport + preuve Docker. |
| Conventions §6 | **~85 %** | Erreurs, pagination, UUID, UTC, rôles, `/internal`. Écarts : zod front, prix « best effort », CORS non prouvé via Traefik. |
| Events §7 | **~80 %** | Enveloppe, exchange topic, DLQ, events conformes. Écarts : pas de 3 retries avant DLQ, pas de publisher confirms/outbox. |
| Déploiement §9 | **~35 %** | Artefacts prêts (Dockerfile, compose, labels Traefik, Consul) mais aucune preuve multi-serveur. |
| Definition of Done §11 | **~60 %** | PR ouvertes non mergées, Postman non exécutée, CI absente. |

**Verdict :**
- **« MS3 logique métier » : prêt** (~90 %).
- **« MS3 intégration réelle » : non**, à cause de MS2 (stock/offres) — dépendance externe.
- **« MS3 livrable noté » : presque**, il manque la preuve de déploiement et la section rapport.

---

## 2. Back-end — §5.3

| Exigence | Statut | Preuve / écart | Action |
|---|---|---|---|
| Créer une réservation : client vérifié (e-mail) et non restreint | ✅ | `requireAuth` + `emailVerified === true` ; `canCreateReservation` vérifie `blockedUntil` | — |
| Appeler MS2 `POST /internal/offers/:id/reserve` (atomique) avant de sauver | ✅ code · ⛔ réel | `MS2Service.reserveStock` appelé avant `prisma.reservation.create` | Dépend de MS2 |
| Sauvegarder la réservation | ✅ | `reservation.service.ts` → `prisma.reservation.create` | — |
| Code de retrait unique + QR data URL | ✅ | `pickupCode @unique`, retry sur `P2002`, `QRCode.toDataURL` | — |
| Cycle `PENDING → ACCEPTED/REFUSED → PICKED_UP`, `CANCELLED`, `EXPIRED` | ✅ | `changeStatus` + table de transitions autorisées | — |
| Actions commerçant : accept / refuse / pickup par code (ownership + statut) | ✅ | `pickupByCode` vérifie `shopId`, `pickup` exige `ACCEPTED` | — |
| Actions client : liste, détail, annulation | ✅ | `/mine`, `/:id`, `/:id/cancel` | — |
| Release MS2 sur cancel/refuse/expire (idempotent) | ✅ | 3 tentatives ; idempotence portée par MS2 (`reservationId + type`) | Vérifier côté MS2 |
| Job d'expiration planifié | ✅ | `setInterval(runExpiration, 60_000)` dans `index.ts` | — |
| Compteur no-show interne + seuil | 🟡 | Compteur + blocage 7 j ; **seuil codé à 5** alors que §12.3 propose 3 | Trancher le seuil (§12.3) |
| Historique client **et** commerçant | 🟡 | Commerçant : `/shop/history` ✅. Client : `GET /:id` inclut `statusHistory` ✅, mais `GET /mine` non | Ajouter l'historique à `/mine` ou documenter |
| Tables `reservations`, `reservation_status_history`, `customer_no_shows` | ✅ | `prisma/schema.prisma` (+ `shop_suspensions` en plus) | — |
| Publie `reservation.created/accepted/refused/cancelled/picked_up/expired` | ✅ | `reservationEvents.service.ts`, `docs/events.md` | — |
| Consomme `merchant.suspended` (annulation optionnelle des actives) | ✅ | `rabbitmq.service.ts` : annule `PENDING`, conserve `ACCEPTED` (accord MS4) | — |

**Points forts hors spec mais attendus par le contrat :** `merchant.reactivated`, `offer.expired/hidden/rejected`, eventId UUIDv5 déterministe, routes de recovery internes, fenêtre de retrait de secours quand MS2 ne fournit pas `pickupStart`.

**Écart d'intégration restant :** sans MS2, aucune création réelle n'aboutit (voulu : le stock doit être réservé atomiquement). Testé avec un mock MS2 : création → `PENDING`, fallback 120 min, annulation → release.

---

## 3. Front-end MS3 — §5.3

| Page / action exigée | Statut | Preuve / écart | Action |
|---|---|---|---|
| Dialog « réserver » sur la page offre (quantité + confirmation) | ✅ | `OfferDetailsPage` ouvre `ReservationDialog` avec l'offre réelle | — |
| Écran succès : code + QR + adresse + rappel paiement | 🟡 | Code + QR + rappel ✅ ; adresse passée à la création mais **non persistée** par MS3 → absente après rechargement | Stocker un snapshot boutique ou enrichir via MS2 |
| Mes réservations (statuts + historique) | ✅ | `ReservationList` (onglets) + `ReservationDetail` avec `statusHistory` | — |
| Détail réservation (code / QR) | ✅ | `ReceiptTicketModal` / `ReservationDetail` | — |
| Confirmation d'annulation | ✅ | `CancelReservationModal` + `CancelImpossibleModal` | — |
| Liste réservations commerçant (accepter / refuser) | ✅ | `/merchant/reservations` + `MerchantDashboard` | — |
| Confirmation pickup (code ou scan QR + paiement / remise) | ✅ | Saisie code + `BarcodeDetector` caméra + mention paiement | Tester sur mobile réel |
| Historique pickup commerçant | ✅ | `getShopHistory` dans `MerchantDashboard` | — |
| Parcours client complet sans offre en dur | ✅ | `off-bakery-01` supprimé ; fallback mock uniquement via `?demo=mock` | — |
| Validation front | 🟡 | Validation manuelle (quantité) ; **pas de zod** côté réservations | Ajouter zod si le prof vérifie §6 |

---

## 4. Paquet livrable — §4

| Élément | Statut | Preuve / écart |
|---|---|---|
| (a) Code du service | ✅ | `services/ms3-reservations/src` |
| (b) Schéma de base | ✅ | `prisma/schema.prisma` + migrations |
| (c) `openapi.yaml` | ✅ | `services/ms3-reservations/openapi.yaml` |
| (d) Pages front | 🟡 | Toutes présentes ; adresse non persistée, pas de zod |
| (e) Collection Postman | ✅ | `postman/FORSA_MS3_Postman_Collection.json` (non exécutée) |
| (f) Dockerfile + README | ✅ | `Dockerfile`, `docker-compose.yml`, `README.md` (build Docker non testé) |
| (g) Section du rapport | ❌ | À rédiger à partir de cette matrice |

---

## 5. Conventions transverses — §6

| Convention | Statut | Preuve / écart |
|---|---|---|
| URLs plurielles, minuscules, kebab-case | ✅ | `/api/reservations`, `/internal/reservations/picked-up` |
| JSON camelCase / colonnes snake_case | ✅ | Prisma `@map`, réponses camelCase |
| IDs UUID | ✅ | `id @default(uuid())` |
| Dates ISO 8601 UTC | ✅ | `toISOString()`, `DateTime` Prisma |
| Erreur `{ error: { code, message, details } }` | ✅ | `errorHandler` + routes internes corrigées |
| Pagination `{ items, page, limit, total }` | 🟡 | ✅ sur les listes ; l'endpoint interne garde `{ data, pagination }` (documenté, curseur) |
| Validation des deux côtés (zod front + back) | 🟡 | Back ✅ (`CreateReservationSchema`) ; front ❌ pas de zod |
| Ne jamais faire confiance au front (prix) | 🟡 | Prix MS2 prioritaire **si disponible** ; sinon valeur client + avertissement (MS2 ne l'expose pas encore) |
| 1 base par service | ✅ | `forsa_ms3_reservations` uniquement |
| `/internal/**` non exposé + `INTERNAL_API_KEY` | ✅ | Labels Traefik sans `/internal`, middleware 403 |
| Rôles vérifiés dans le service | ✅ | `requireRole('CUSTOMER' / 'MERCHANT')` |
| JWT vérifié localement (clé publique MS1) | ✅ | `AuthService.getPublicKey()` |
| `X-Request-Id` | ✅ | `loggerMiddleware` de `@forsa/common` |
| CORS limité au front | 🟡 | `CORS_ORIGINS` implémenté ; pas de preuve via Traefik |
| Secrets hors dépôt | ✅ | `.env` ignoré, `.env.example` fourni, clés non suivies |
| Rate limiting login/register | ➖ | Responsabilité MS1 |
| Échappement XSS / CSRF | 🟡 | React échappe par défaut ; tokens hors cookies → CSRF faible ; non audité formellement |

---

## 6. Événements RabbitMQ — §7

| Exigence | Statut | Preuve / écart |
|---|---|---|
| Exchange topic `forsa.events`, routing `entity.action` | ✅ | `packages/common/src/rabbitmq/index.ts` |
| Enveloppe `eventId, type, occurredAt, payload` | ✅ | `EventEnvelope` + `docs/events.md` |
| File durable par service, bindings ciblés | ✅ | `subscribe()` → `assertQueue({ durable: true })` |
| Consommateurs idempotents (ignorer un `eventId` déjà traité) | 🟡 | Pas de table `processed_events` ; idempotence par opérations (upsert suspension, `updateMany` conditionnel) |
| Échec → DLQ **après 3 retries** | ❌ | DLQ branchée, mais `nack(msg, false, false)` = départ immédiat en DLQ, sans 3 tentatives |
| Publisher confirms / outbox | ❌ | Publication best-effort (`channel.publish`), pas de confirms ni d'outbox |
| Payloads exacts documentés | ✅ | `docs/events.md` v1.1 (PR #5) |

---

## 7. Flux métier — §8

| Flux | Statut | Commentaire |
|---|---|---|
| B1. Client réserve (quantité) | ✅ front | Dialog + appel MS3 |
| B2. MS3 vérifie le client puis réserve le stock MS2 | ✅ code · ⛔ MS2 | Bloquant tant que MS2 n'est pas dispo |
| B3. MS3 sauve, génère code + QR, publie `reservation.created` | ✅ | Testé avec mock MS2 |
| B4. Accept/refuse, release une seule fois | ✅ | Release sur états terminaux, 3 essais |
| B5. Pickup par code/QR, event `reservation.picked_up` | ✅ | Code + caméra ; événement déterministe |
| C. Suspension automatique (MS4 → MS3) | ✅ | `merchant.suspended` consommé, `PENDING` annulées, retrait `ACCEPTED` gated `acceptedAt < suspendedAt` |

---

## 8. Déploiement / infra — §9

| Exigence | Statut | Preuve / écart |
|---|---|---|
| Dockerfile + compose par service | ✅ | `services/ms3-reservations/Dockerfile`, `docker-compose.yml` |
| Env : `CONSUL_URL`, `RABBITMQ_URL`, `DATABASE_URL`, `SERVICE_HOST`, `INTERNAL_API_KEY` | ✅ | `.env.example` |
| Enregistrement Consul + health check `/health` | ✅ code | `ConsulRegistry` dans `index.ts` |
| Tags Traefik, `/internal` exclu | ✅ code | `traefikPathPrefixes: ['/api/reservations']` + labels compose |
| Preuve multi-serveur (S0/S3, IP distinctes) | ❌ | À faire : captures Consul UI, Traefik dashboard, IP serveurs |
| Load-balancing (2 instances) | ❌ | À faire pour la démo |
| Test docker build / compose | 🟡 | Fichiers écrits, **pas exécutés** |
| CI lint + tests sur PR | ❌ | Aucun workflow `.github/workflows` (seulement `CODEOWNERS`) |

---

## 9. Definition of Done — §11

| Critère | Statut | Commentaire |
|---|---|---|
| Code mergé par PR | ❌ | PR #5 (docs) et #6 (code) ouvertes, non mergées |
| Endpoint dans `openapi.yaml` | ✅ | Tous les endpoints MS3 |
| Testé dans Postman | 🟡 | Collection livrée, exécution manuelle à faire |
| Front connecté + vérifié mobile/desktop | 🟡 | Vérifié desktop ; mobile à refaire |
| Aucun secret dans le dépôt | ✅ | Vérifié (`git check-ignore`) |

---

## 10. Décisions ouvertes qui impactent MS3 — §12

| Décision | Impact MS3 | Statut |
|---|---|---|
| §12.3 Seuil no-show (3 proposé) | Code à 5 | **À trancher** |
| §12.6 Délai d'expiration + fenêtre de retrait | Fallback 120 min en attendant MS2 | **À trancher** |
| §12.7 Source des notes/ventes | MS3 publie `picked_up`, MS1/MS2/MS4 stockent | Dépend des autres |
| Stratégie retries/DLQ (3 tentatives) | À corriger dans `@forsa/common` (impacte tous les services) | **À arbitrer équipe** |

---

## 11. Plan d'action avant le freeze (10/12)

**P0 — démo**
1. MS2 : `GET /internal/offers/:id` + `pickupStart/pickupEnd` (ou valider le fallback 120 min).
2. MS2 : émettre `offer.hidden` / `offer.rejected` / `offer.expired`.
3. Merger #5 puis retarget/merger #6.
4. Exécuter la collection Postman sur un MS2 réel (preuve).

**P1 — note**
5. Trancher le seuil no-show (3 ou 5) et le documenter.
6. Ajouter l'historique client à `/mine` (ou documenter le choix).
7. Persister un snapshot boutique/adresse sur la réservation (ou l'assumer).
8. Ajouter zod côté front (réservation).
9. Déployer MS3 sur S3 + captures de preuve (Consul, Traefik, app).

**P2 — robustesse**
10. 3 retries avant DLQ + publisher confirms/outbox (commun).
11. CI (lint + tests) pour MS3.
12. Tests `supertest` des règles critiques (rôles, expiration, release unique).

---

## 12. Preuves à joindre au rapport

| Preuve | Commande / source |
|---|---|
| Build | `npm run build --workspace=packages/common && npm run build --workspace=services/ms3-reservations` |
| Tests | `npm test --workspace=services/ms3-reservations` → 10/10 |
| Santé | `GET /health` → `{ status: "UP" }` |
| OpenAPI | `services/ms3-reservations/openapi.yaml` |
| Internal protégé | `GET /internal/reservations/picked-up` sans clé → `403` |
| Curseur | Pagination + `400 INVALID_CURSOR` |
| Déterminisme eventId | UUIDv5 `reservation.picked_up` + même id → même UUID |
| Seed | `npm run seed` → 3 réservations |
| Postman | `postman/FORSA_MS3_Postman_Collection.json` |
| Contrat events | `docs/events.md` (PR #5) |
