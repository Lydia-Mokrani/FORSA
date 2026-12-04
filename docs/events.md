# FORSA (فرصة) — Catalogue Officiel des Événements RabbitMQ
**Version :** 2.1 (Contrat d'intégration unifié MS1, MS2, MS3, MS4, MS5)  
**Exchange :** `forsa.events` (Type : `topic`, Durable)  
**Convention de routage :** `<entité>.<action>` (ex: `user.registered`, `shop.created`, `offer.published`)  
**Dead-Letter Queue :** `forsa.dlq` (après échec de traitement)  
**Broker unifié (S0 - 10.0.0.10:5672) :** `amqp://forsa_user:forsa_password@10.0.0.10:5672`

---

## 1. Structure de l'Enveloppe Standard (DomainEvent)
Tous les messages publiés sur `forsa.events` respectent obligatoirement cette enveloppe standard JSON :

```typescript
interface EventEnvelope<T> {
  eventId: string;       // UUID v4 unique pour garantir l'idempotence des consommateurs
  type: string;          // Routing key (ex: "shop.created", "offer.published")
  occurredAt: string;    // Horodatage ISO 8601 UTC (ex: "2026-11-21T12:00:00.000Z")
  payload: T;            // Données métier typées (alias standard accessible via event.payload ou event.data)
}
```

---

## 2. Événements émis par MS1 (Accounts & Shops — Hambli Hiba)

### `user.registered`
* **Rôle :** Alimente la table `contacts` de MS5 (userId, email, fullName, role). N'envoie aucun e-mail à lui seul.
* **Consommateurs :** MS5 (Notifications — `q.ms5-notifications.user.registered`)
* **Statut producteur :** publié par MS1 depuis le commit `097d921` (branche `feature/ms1-accounts`). `email` et `fullName` peuvent être `null`.
* **Payload :**
```json
{
  "userId": "uuid",
  "email": "client@example.com",
  "fullName": "Karim Benali",
  "role": "CUSTOMER"
}
```
* **Note :** `email` et `fullName` sont nullables ; MS5 stocke le contact tel quel et n'envoie pas d'e-mail si `email` est `null`.

### `password.reset_requested`
* **Rôle :** Déclenche l'envoi de l'e-mail de réinitialisation de mot de passe.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "userId": "uuid",
  "email": "client@example.com",
  "resetToken": "token-reset-xyz",
  "expiresAt": "2026-11-21T13:00:00.000Z"
}
```

### `shop.created`
* **Rôle :** Informe MS2 pour l'initialisation du snapshot de la boutique (`shop_snapshots`), ainsi que MS4/MS5.
* **Consommateurs :** MS2 (Catalogue - initialisation snapshot), MS4, MS5 (`q.ms5-notifications.shop.created` — table `shops`)
* **Payload :**
```json
{
  "shopId": "uuid-boutique",
  "merchantId": "uuid-utilisateur-commercant",
  "userId": "uuid-utilisateur-commercant",
  "name": "Boulangerie La Rose",
  "address": "12 Rue des Frères, Boumerdès",
  "latitude": 36.7588,
  "longitude": 3.4756,
  "phone": "+213555123456",
  "status": "PENDING"
}
```

### `shop.updated`
* **Rôle :** Notifie MS2 d'une modification des informations de la boutique (nom, coordonnées GPS, adresse).
* **Consommateurs :** MS2 (Catalogue - mise à jour `shop_snapshots`)
* **Payload :**
```json
{
  "shopId": "uuid-boutique",
  "merchantId": "uuid-utilisateur-commercant",
  "userId": "uuid-utilisateur-commercant",
  "name": "Boulangerie La Rose Gourmande",
  "address": "14 Rue des Frères, Boumerdès",
  "latitude": 36.7590,
  "longitude": 3.4760,
  "phone": "+213555123456",
  "status": "APPROVED"
}
```

### `shop.status_changed`
* **Rôle :** Notifie MS2 du changement de statut d'une boutique (`APPROVED`, `SUSPENDED`, `PENDING`).
* **Consommateurs :** MS2 (Catalogue - mise à jour du statut `shop_snapshots`)
* **Payload :**
```json
{
  "shopId": "uuid-boutique",
  "merchantId": "uuid-utilisateur-commercant",
  "userId": "uuid-utilisateur-commercant",
  "status": "APPROVED",
  "reason": "Documents validés"
}
```

### `merchant.submitted`
* **Rôle :** Notifie MS4 qu'un commerçant a téléversé ses pièces légales pour examen.
* **Consommateurs :** MS4 (Trust & Moderation)
* **Payload :**
```json
{
  "shopId": "uuid-boutique",
  "merchantId": "uuid-utilisateur-commercant",
  "userId": "uuid-utilisateur-commercant",
  "name": "Boulangerie La Rose",
  "documentsCount": 3
}
```

### `merchant.suspended`
* **Rôle :** Émis lors de la suspension d'un commerçant (depuis MS1 ou MS4).
* **Consommateurs :** MS2 (masquage de toutes les offres actives), MS3 (blocage réservations), MS5 (notification)
* **Payload :**
```json
{
  "merchantId": "uuid-utilisateur-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-utilisateur-commercant",
  "reason": "Suspension pour non-conformité ou signalements répétés",
  "suspendedAt": "2026-11-21T12:00:00.000Z"
}
```

### `merchant.reactivated`
* **Rôle :** Émis lors de la réactivation d'un commerçant préalablement suspendu.
* **Consommateurs :** MS2 (restauration des offres non expirées vers l'état ACTIVE), MS5 (notification)
* **Payload :**
```json
{
  "merchantId": "uuid-utilisateur-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-utilisateur-commercant"
}
```

---

## 3. Événements émis par MS2 (Catalogue & Search — Mokrani May Lydia)

### `offer.needs_verification`
* **Rôle :** Déclenché lors de la création d'un panier emballé nécessitant une vérification OCR de date.
* **Consommateurs :** MS4 (Trust & Moderation)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "productExpiryDate": "2026-12-31T00:00:00.000Z",
  "typedExpiryDate": "2026-12-31T00:00:00.000Z",
  "photoUrl": "http://10.0.0.12:3002/media/photo.jpg",
  "datePhotoUrl": "http://10.0.0.12:3002/media/photo.jpg"
}
```

### `offer.published`
* **Rôle :** Offre active et visible sur le catalogue public.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "categoryId": "uuid-categorie",
  "name": "Panier viennoiseries du soir",
  "originalPrice": 1200,
  "discountedPrice": 450,
  "quantityAvailable": 5
}
```

### `offer.expired`
* **Rôle :** Retrait de l'offre expirée par cron job.
* **Consommateurs :** MS3 (annulation réservations en attente), MS5 (Notifications)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique"
}
```

### `offer.sold_out`
* **Rôle :** Quantité disponible tombée à 0.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique"
}
```

---

## 4. Événements émis par MS3 (Reservations — Rebahi Doua)

### `reservation.created`
* **Rôle :** Confirmation de commande client, traçabilité et alerte commerçant.
* **Consommateurs :** MS4 (éligibilité future d'avis), MS5 (`q.ms5-notifications.reservations` — client + commerçant)
* **Payload :**
```json
{
  "reservationId": "uuid-reservation",
  "customerId": "uuid-client",
  "shopId": "uuid-boutique",
  "offerId": "uuid-offre",
  "quantity": 2,
  "code": "FRS-8492"
}
```
* **Note MS5 :** `code` est le code de retrait. Il n'est jamais journalisé et n'est envoyé qu'au client, jamais au commerçant.
* **TODO MS5 :** le rappel de retrait n'est pas implémenté car `pickupDeadline` est absent de ce contrat.

### `reservation.accepted`
* **Rôle :** Le commerçant accepte la réservation.
* **Consommateurs :** MS5 (`q.ms5-notifications.reservations` — client)
* **Payload :**
```json
{
  "reservationId": "uuid-reservation",
  "customerId": "uuid-client",
  "shopId": "uuid-boutique",
  "offerId": "uuid-offre"
}
```

### `reservation.picked_up`
* **Rôle :** **Confirmation du retrait physique** : incrémente les compteurs de vente et ouvre le droit à l'avis client.
* **Consommateurs :** MS1 (compteur profil boutique), MS2 (incrémentation `shop_snapshots.sales_count`), MS4 (déblocage avis), MS5 (notification client)
* **Payload :**
```json
{
  "reservationId": "uuid-reservation",
  "customerId": "uuid-client",
  "shopId": "uuid-boutique",
  "offerId": "uuid-offre"
}
```

### `reservation.expired` / `reservation.cancelled` / `reservation.refused`
* **Rôle :** Annulation ou expiration d'une réservation (restitution du stock via appel MS2 et trace no-show).
* **Consommateurs :** MS2 (restitution stock via appel synchrone /internal), MS5 (Notifications — client ; commerçant en plus pour `cancelled`)
* **Payload :**
```json
{
  "reservationId": "uuid-reservation",
  "customerId": "uuid-client",
  "shopId": "uuid-boutique",
  "offerId": "uuid-offre"
}
```

---

## 5. Événements émis par MS4 (Trust & Moderation — Rafes Maroua)

### `merchant.approved`
* **Rôle :** Validation administrative des justificatifs légaux d'un commerce.
* **Consommateurs :** MS1 (mise à jour statut), MS2 (activation des droits commerçant), MS5 (`q.ms5-notifications.merchants` — e-mail de félicitations)
* **Note MS5 :** émis par MS1 **et** MS4 ; déduplication métier via `merchant.approved:<shopId>:<decidedAt>`, une seule notification par décision.
* **Payload :**
```json
{
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-commercant",
  "adminId": "uuid-admin",
  "decidedAt": "2026-11-21T12:00:00.000Z"
}
```

### `merchant.rejected`
* **Rôle :** Refus administratif des justificatifs légaux d'un commerce.
* **Consommateurs :** MS1 (statut `REJECTED`), MS5 (`q.ms5-notifications.merchants` — notification avec motif)
* **Payload :**
```json
{
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-commercant",
  "reason": "Documents illisibles",
  "decidedAt": "2026-11-21T12:00:00.000Z"
}
```
* **Note MS5 :** émis par MS1 et MS4 ; déduplication métier via `merchant.rejected:<shopId>:<decidedAt>`.

### `merchant.suspended`
* **Rôle :** Déclenché automatiquement suite à 5 signalements vérifiés ou par un administrateur.
* **Consommateurs :** MS1 (statut SUSPENDED), MS2 (masquage offres actives), MS3 (blocage commandes), MS5 (`q.ms5-notifications.merchants` — alerte)
* **Note MS5 :** émis par MS1 et MS4 ; déduplication métier via `merchant.suspended:<shopId>:<suspendedAt>`.
* **Payload :**
```json
{
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-commercant",
  "reason": "THRESHOLD_EXCEEDED_5_REPORTS",
  "totalReports": 5,
  "suspendedAt": "2026-11-21T12:00:00.000Z"
}
```

### `merchant.reactivated`
* **Rôle :** Réactivation d'un commerce précédemment suspendu.
* **Consommateurs :** MS1 (statut `APPROVED`), MS2 (restauration des offres non expirées), MS5 (`q.ms5-notifications.merchants` — notification)
* **Payload :**
```json
{
  "merchantId": "uuid-commercant",
  "shopId": "uuid-boutique",
  "userId": "uuid-commercant",
  "reactivatedAt": "2026-11-21T12:00:00.000Z"
}
```
* **Note MS5 :** déduplication métier via `merchant.reactivated:<shopId>:<reactivatedAt>`.

### `offer.date_verified`
* **Rôle :** Date OCR validée avec succès.
* **Consommateurs :** MS2 (activation de l'offre `ACTIVE`), MS5 (`q.ms5-notifications.offers` — notification commerçant)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "shopId": "uuid-boutique",
  "verified": true,
  "verifiedDate": "2026-12-31",
  "confidence": 0.94
}
```

### `offer.date_verified.rejected`
* **Rôle :** Date OCR rejetée ou illisible.
* **Consommateurs :** MS2 (passage statut à `REJECTED`), MS5 (notification refus avec motif)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "shopId": "uuid-boutique",
  "verified": false,
  "rejectionReason": "Date de péremption dépassée ou étiquette illisible"
}
```

### `offer.manual_review`
* **Rôle :** Indique que l'offre nécessite une revue visuelle humaine (confiance OCR moyenne).
* **Consommateurs :** MS2 (maintien dans l'état `PENDING_VERIFICATION`), MS5 (notification commerçant)
* **Payload :**
```json
{
  "offerId": "uuid-offre",
  "shopId": "uuid-boutique",
  "reason": "Faible indice de confiance OCR"
}
```

### `shop.rating_updated`
* **Rôle :** Diffusion de la note moyenne recalculée suite à un avis client vérifié.
* **Consommateurs :** MS1 (profil boutique), MS2 (mise à jour `shop_snapshots.average_rating`)
* **Payload :**
```json
{
  "shopId": "uuid-boutique",
  "averageRating": 4.65,
  "salesCount": 38,
  "totalReviews": 38
}
```

---

## 6. Événements consommés par MS5 (Notifications)

### Files et bindings

| File durable | Routing keys (bindings exacts) |
|--------------|--------------------------------|
| `q.ms5-notifications.user.registered` | `user.registered` |
| `q.ms5-notifications.shop.created` | `shop.created` |
| `q.ms5-notifications.reservations` | `reservation.created`, `reservation.accepted`, `reservation.refused`, `reservation.cancelled`, `reservation.picked_up`, `reservation.expired` |
| `q.ms5-notifications.merchants` | `merchant.approved`, `merchant.rejected`, `merchant.suspended`, `merchant.reactivated` |
| `q.ms5-notifications.offers` | `offer.date_verified`, `offer.date_verified.rejected`, `offer.manual_review` |
| file historique OTP | `email.send` |

* Files `durable: true` déclarées au démarrage, DLX `forsa.dlq.exchange`, un binding exact par routing key (pas de wildcard). Les bindings sont rejoués après reconnexion.

### Effets par événement
| Événement | Destinataire | IN_APP | EMAIL |
|-----------|--------------|--------|-------|
| `user.registered` | — | — | — (upsert `contacts`) |
| `shop.created` | — | — | — (upsert `shops`) |
| `reservation.created` | client (`customerId` → `contacts`) + commerçant (`shopId` → `shops.userId`) | oui | oui |
| `reservation.cancelled` | client + commerçant | oui | oui |
| `reservation.accepted` / `refused` / `picked_up` / `expired` | client | oui | oui |
| `merchant.*` | propriétaire (`userId` sinon `merchantId`) | oui | oui |
| `offer.*` | propriétaire via `offerId`/`shopId` → `shops.userId` | oui | oui |

* Le code de retrait n'est inclus que dans l'e-mail **client**, jamais dans l'e-mail commerçant ni dans les logs.
* Contact introuvable, sans e-mail ou boutique introuvable : avertissement **sans donnée personnelle**, e-mail ignoré, IN_APP conservé si `userId` connu. `offer.*` sans boutique : événement marqué traité, aucune notification.
* Locale : `payload.locale` si présent, sinon `EMAIL_DEFAULT_LOCALE` (`fr`).

### Idempotence
* Clé = `eventId` du message ; à défaut, clé stable dérivée de `type` + payload canonique (`derived:<sha256>`).
* L'écriture `processed_events` se fait **dans la même transaction** que les lignes `notifications` ; un échec annule l'ensemble et laisse le message rejouable.
* `merchant.approved`, `merchant.suspended` et `merchant.reactivated` sont publiés **uniquement par MS4** (accord MS1/MS4). MS1 les consomme et n'émet que `shop.status_changed` vers MS2. MS5 conserve néanmoins une déduplication par routing key + `shopId` + `decidedAt`/`suspendedAt`/`reactivatedAt` pour absorber toute republication.
* Les décisions commerçant utilisent la clé métier `business:<type>:<shopId>:<timestamp>` : `decidedAt` pour `merchant.approved`/`merchant.rejected`, `suspendedAt` pour `merchant.suspended`, `reactivatedAt` pour `merchant.reactivated`, avec repli sur `occurredAt`.

### Envoi des e-mails et reprise
* Lignes `channel = EMAIL`, `status = QUEUED`, `next_attempt_at = now` à la création.
* Worker : claim atomique par `updateMany` (`status = QUEUED` et `next_attempt_at <= now`) qui avance `next_attempt_at` de `EMAIL_SEND_LEASE_MS` ; envoi seulement si `count === 1` (deux instances ne doublonnent pas).
* Succès → `SENT`, `sent_at`, `last_error = null`. Échec → `attempts + 1`, `last_error`, backoff exponentiel `EMAIL_RETRY_BASE_MS × 2^(attempts-1)` plafonné à 1 h, puis `FAILED` à `EMAIL_MAX_ATTEMPTS` (défaut 5).
* Le polling des lignes `QUEUED` reprend après redémarrage ; aucune file en mémoire.

### Écarts connus
* **Rappel de retrait non implémenté (TODO)** : `reservation.created` ne fournit pas `pickupDeadline`.

