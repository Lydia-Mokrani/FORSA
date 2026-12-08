# FORSA (فرصة) — Catalogue Officiel des Événements RabbitMQ
**Version :** 1.1  
**Exchange :** `forsa.events` (Type : `topic`, Durable)  
**Convention de routage :** `<entité>.<action>` (ex: `user.registered`, `offer.published`)  
**Dead-Letter Queue :** `forsa.dlq` (après 3 tentatives infructueuses)

---

## 1. Structure de l'Enveloppe Standard
Tous les messages publiés sur `forsa.events` doivent impérativement respecter cette structure JSON :

```typescript
interface EventEnvelope<T> {
  eventId: string;       // UUID v4, ou UUID v5 déterministe (voir §1.1)
  type: string;          // Ex: "reservation.created"
  occurredAt: string;    // Date ISO 8601 UTC (ex: "2026-11-20T17:30:00.000Z")
  payload: T;            // Données métier typées
  data?: T;              // Alias transitoire de payload (compatibilité)
}
```

> **Règle de consommation :** toujours lire `event.payload ?? event.data`, et utiliser
> `event.eventId` pour la déduplication (`ProcessedEvent` côté MS4).

### 1.1 EventId déterministe (UUIDv5) — événements de réservation
Les événements du cycle de vie d'une réservation (`reservation.*`) utilisent un
`eventId` **déterministe** afin qu'un republish soit dédupliqué par les consumers.

| Paramètre | Valeur |
|---|---|
| Algorithme | UUIDv5 (RFC 4122, SHA-1) |
| Namespace figé | `0f9c8b1e-2f4a-5b6c-8d7e-1a2b3c4d5e6f` |
| Nom (`name`) | `"<eventType>:<reservationId>"` |
| Exemple | `uuidv5("reservation.picked_up:7f3c…", "0f9c8b1e-2f4a-5b6c-8d7e-1a2b3c4d5e6f")` |

**Invariant :** même `reservationId` + même `eventType` ⇒ **toujours le même `eventId`**.
Un événement republié (recovery) réutilise donc exactement le même identifiant.
Le namespace est exposé par `@forsa/common` : `FORSA_EVENT_NAMESPACE` +
`buildDeterministicEventId(eventType, aggregateId)`.

---

## 2. Événements émis par MS1 (Accounts & Shops — Hambli Hiba)

### `user.registered`
* **Rôle :** Informe MS5 pour l'envoi de l'e-mail de confirmation et la mise à jour du carnet de contacts.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "userId": "uuid",
  "email": "client@example.com",
  "fullName": "Karim Benali",
  "role": "CUSTOMER",
  "verificationToken": "token-hash-12345"
}
```

### `password.reset_requested`
* **Rôle :** Déclenche l'envoi de l'e-mail contenant le lien de réinitialisation sécurisé.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "userId": "uuid",
  "email": "client@example.com",
  "resetToken": "token-reset-xyz",
  "expiresAt": "2026-11-20T18:00:00.000Z"
}
```

### `merchant.submitted`
* **Rôle :** Notifie MS4 qu'un nouveau commerçant a complété sa boutique et téléversé ses 3 justificatifs pour examen.
* **Consommateurs :** MS4 (Trust & Moderation)
* **Payload :**
```json
{
  "userId": "uuid",
  "shopId": "uuid",
  "shopName": "Boulangerie La Rose",
  "address": "12 Rue des Frères, Boumerdès",
  "latitude": 36.7588,
  "longitude": 3.4756,
  "documents": [
    { "type": "COMMERCIAL_REGISTER", "fileUrl": "/uploads/documents/doc1.pdf" },
    { "type": "TAX_ID", "fileUrl": "/uploads/documents/doc2.pdf" },
    { "type": "STOREFRONT", "fileUrl": "/uploads/documents/doc3.jpg" }
  ]
}
```

---

## 3. Événements émis par MS2 (Catalogue & Search — Mokrani May Lydia)

### `offer.needs_verification`
* **Rôle :** Envoie l'image de la date de péremption d'un produit emballé à MS4 pour analyse OCR.
* **Consommateurs :** MS4 (Trust & Moderation)
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "title": "Lot de yaourts aux fruits",
  "typedExpiryDate": "2026-11-25",
  "photoUrl": "/uploads/offers/date-photo-789.jpg"
}
```

### `offer.published`
* **Rôle :** Notifie qu'une offre est désormais active et visible sur le catalogue public.
* **Consommateurs :** MS5 (Notifications)
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "shopName": "Boulangerie La Rose",
  "title": "Panier viennoiseries du soir",
  "originalPrice": 1200,
  "discountedPrice": 450,
  "discountPercentage": 62,
  "quantityAvailable": 5,
  "pickupStart": "2026-11-20T18:00:00.000Z",
  "pickupEnd": "2026-11-20T19:30:00.000Z"
}
```

### `offer.expired`
* **Rôle :** Informe que l'offre a dépassé sa date/heure de validité et a été retirée du catalogue.
* **Émetteur :** MS2 (propriétaire du cycle de vie des offres)
* **Consommateurs :** MS3 (annule les réservations `PENDING`), MS5 (Notifications)
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "reason": "EXPIRES_AT_REACHED"
}
```

### `offer.hidden`
* **Rôle :** Informe qu'une offre a été masquée (ex: boutique suspendue) et ne peut plus être honorée.
* **Émetteur :** MS2 (propriétaire du cycle de vie des offres)
* **Consommateurs :** MS3 (annule `PENDING` et `ACCEPTED`), MS4 (si pertinent), MS5.
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "reason": "MERCHANT_SUSPENDED"
}
```

### `offer.rejected`
* **Rôle :** Informe qu'une offre a été rejetée par la modération/OCR et ne sera jamais publiée.
* **Émetteur :** MS2 (propriétaire du cycle de vie des offres)
* **Consommateurs :** MS3 (annule `PENDING` et `ACCEPTED`), MS5.
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "reason": "REJECTED_BY_MODERATION"
}
```

> **Ownership :** MS4 ne publie **pas** `offer.hidden` / `offer.rejected` (elle ne possède
> pas la modération des offres). Ces événements sont émis par **MS2**.

---

## 4. Événements émis par MS3 (Reservations — Rebahi Doua)

### `reservation.created`
* **Rôle :** Informe MS4 (pour l'éligibilité future d'avis/signalement) et MS5 (envoi e-mail de confirmation + notification commerçant).
* **Consommateurs :** MS4 (Trust), MS5 (Notifications)
* **eventId :** UUIDv5 déterministe (`reservation.created:<reservationId>`)
* **Payload :**
```json
{
  "reservationId": "uuid",
  "customerId": "uuid",
  "customerEmail": "client@example.com",
  "customerName": "Karim Benali",
  "shopId": "uuid",
  "offerId": "uuid",
  "quantity": 2,
  "totalPrice": "900.00",
  "pickupCode": "FRS-8492",
  "pickupStart": "2026-11-20T18:00:00.000Z",
  "pickupEnd": "2026-11-20T20:00:00.000Z"
}
```
* `customerName` est optionnel (`null` si indisponible).
* `totalPrice` est une **chaîne décimale** (`"900.00"`).

### `reservation.picked_up`
* **Rôle :** **Événement clé du cycle de vie** : confirme la transaction physique, débloque l'avis client, incrémente les ventes.
* **Consommateurs :** MS1 (comptage ventes shop), MS2 (statistiques dashboard), MS4 (déblocage avis), MS5 (notification client).
* **eventId :** UUIDv5 déterministe (`reservation.picked_up:<reservationId>`)
* **Payload :**
```json
{
  "reservationId": "uuid",
  "customerId": "uuid",
  "customerEmail": "client@example.com",
  "customerName": "Karim Benali",
  "shopId": "uuid",
  "offerId": "uuid",
  "quantity": 2,
  "completedAt": "2026-11-20T18:45:00.000Z"
}
```
* `completedAt` provient de `Reservation.pickedUpAt` (ISO 8601 UTC).
* `customerEmail` / `customerName` sont optionnels mais fournis par MS3.

### `reservation.cancelled`
* **Rôle :** Notifie l'annulation d'une réservation (client, suspension commerçant
  ou retrait d'offre). Libère le stock et permet à MS4 de révoquer une éligibilité.
* **Consommateurs :** MS2 (remise en stock), MS4 (révocation d'éligibilité), MS5 (Notifications)
* **eventId :** UUIDv5 déterministe (`reservation.cancelled:<reservationId>`)
* **Payload exact :**
```json
{
  "reservationId": "uuid",
  "customerId": "uuid",
  "customerEmail": "client@example.com",
  "customerName": "Karim Benali",
  "shopId": "uuid",
  "offerId": "uuid",
  "quantity": 2,
  "reason": "CUSTOMER_CANCELLED"
}
```
* **Reason codes autorisés pour `reservation.cancelled` :**

| Code | Déclencheur |
|---|---|
| `CUSTOMER_CANCELLED` | Le client annule lui-même (`POST /:id/cancel`) |
| `MERCHANT_SUSPENDED` | Annulation automatique des `PENDING` à la suspension boutique |
| `OFFER_WITHDRAWN` | Offre `HIDDEN` / `REJECTED` (MS2) → annulation `PENDING` + `ACCEPTED` |
| `OFFER_EXPIRED` | Offre `EXPIRED` (MS2) → annulation des `PENDING` |

* `customerEmail` / `customerName` sont optionnels mais fournis par MS3.
* **Aucun** de ces codes n'incrémente le compteur no-show.

### `reservation.expired`
* **Rôle :** Notifie une échéance non honorée (fin de fenêtre de retrait).
* **Consommateurs :** MS2 (remise en stock), MS4 (révocation d'éligibilité), MS5 (Notifications)
* **eventId :** UUIDv5 déterministe (`reservation.expired:<reservationId>`)
* **Payload :** identique à `reservation.cancelled` (mêmes champs).
* **Reason codes autorisés :**

| Code | Déclencheur | No-show |
|---|---|---|
| `CUSTOMER_NO_SHOW` | `ACCEPTED` non retirée, boutique active | **Oui** (seul cas) |
| `DEADLINE_PASSED` | `PENDING` dont la fenêtre est dépassée | Non |
| `MERCHANT_SUSPENDED` | `ACCEPTED` non retirée pendant une suspension | Non |

### `reservation.refused`
* **Rôle :** Notifie un refus commerçant.
* **Consommateurs :** MS2 (remise en stock), MS4, MS5.
* **eventId :** UUIDv5 déterministe (`reservation.refused:<reservationId>`)
* **Payload :** identique à `reservation.cancelled`, champ `reason` inclus.
* **Champ `reason` (dans le payload d'événement) :**
  * **Type :** `string` (obligatoire, jamais `null` dans l'événement).
  * **Valeur par défaut :** `"MERCHANT_REFUSED"` quand le commerçant ne fournit
    aucun motif via `POST /api/reservations/{id}/refuse` (`{ "reason": "..." }`
    optionnel côté requête HTTP).
  * **Valeur libre :** si le commerçant fournit un motif, MS3 le propage tel quel
    dans `payload.reason` **et** le persiste dans `Reservation.refusalReason`.
    Il n'y a **pas** de code fermé pour ce libellé : c'est un texte métier libre.
    Les consumers (MS4/MS5) doivent le traiter comme une chaîne opaque,
    jamais comme un enum.

> **Politique no-show :** MS3 n'incrémente le compteur client **que** pour
> `ACCEPTED → EXPIRED` avec `reason = CUSTOMER_NO_SHOW`. Une suspension
> commerçant ou un retrait d'offre ne pénalise jamais le client.
>
> **Suspension commerçant :** les réservations `PENDING` sont annulées
> (`MERCHANT_SUSPENDED`). Les réservations déjà `ACCEPTED` restent valides et
> peuvent être retirées **uniquement si `acceptedAt < suspendedAt`** (timestamp
> d'acceptation antérieur au début de la suspension, et non simple statut
> courant). Cette vérification est faite dans `ReservationService.pickup`.

---

## 5. Événements émis par MS4 (Trust & Moderation — Rafes Maroua)

### `merchant.approved`
* **Rôle :** Autorise le commerçant à créer et publier des offres.
* **Consommateurs :** MS1 (mise à jour statut), MS2 (activation droits), MS5 (e-mail d'approbation).
* **Payload :**
```json
{
  "shopId": "uuid",
  "userId": "uuid",
  "adminId": "uuid",
  "decidedAt": "2026-11-20T17:00:00.000Z"
}
```

### `merchant.suspended`
* **Rôle :** **Déclenché automatiquement au 5ᵉ signalement distinct**. Bloque le commerce et masque instantanément ses offres.
* **Consommateurs :** MS1 (statut SUSPENDED), MS2 (masquage offres actives), MS3 (blocage nouvelles réservations + annulation des `PENDING`), MS5 (notification d'urgence).
* **Payload :**
```json
{
  "shopId": "uuid",
  "userId": "uuid",
  "merchantId": "uuid",
  "reason": "THRESHOLD_EXCEEDED_5_REPORTS",
  "totalReports": 5,
  "suspendedAt": "2026-11-20T17:15:00.000Z"
}
```
* **MS3 utilise `shopId`** comme clé. Le champ `merchantId` est conservé pour compatibilité MS2.

### `merchant.reactivated`
* **Rôle :** Lève une suspension après décision admin. MS3 réactive la boutique et réautorise les nouvelles réservations.
* **Consommateurs :** MS1 (statut réactivé), MS2 (réaffichage des offres), MS3 (levée de suspension persistée), MS5.
* **Payload :**
```json
{
  "shopId": "uuid",
  "userId": "uuid",
  "merchantId": "uuid",
  "adminId": "uuid",
  "reactivatedAt": "2026-11-21T09:00:00.000Z"
}
```
* **Persistance MS3 :** table `shop_suspensions` (`shopId` unique, `reason`,
  `sourceEventId`, `suspendedAt`, `reactivatedAt`). Une boutique est suspendue
  tant que `reactivatedAt` est `null`. L'état survit aux redémarrages.
* Événements obsolètes ignorés : `reactivatedAt` antérieur à la suspension courante
  n'a aucun effet.

### Reservation cancellation rule (MS3)

`merchant.suspended` and `offer.hidden` can both target the same reservation.
Cancellation is **idempotent and first-writer-wins**: the stored reason is the
one of the first triggering event (`MERCHANT_SUSPENDED` or
`OFFER_WITHDRAWN`); later events do not change the reservation status or the
reason and must not call `POST /internal/offers/:id/release` a second time.
Both reasons are valid. Reporting that needs a canonical cause should derive it
at read time with `MERCHANT_SUSPENDED` taking precedence, without mutating the
cancellation history. (Source: MS2 Django docs/events.md, commit `18f5a4b`.)

### `offer.date_verified`
* **Rôle :** Résultat de l'analyse OCR effectuée sur l'emballage.
* **Consommateurs :** MS2 (Catalogue), MS5 (Notification commerçant si refus ou incertitude).
* **Payload :**
```json
{
  "offerId": "uuid",
  "shopId": "uuid",
  "result": "MATCH",
  "confidence": 0.92,
  "extractedDate": "2026-11-25",
  "typedDate": "2026-11-25"
}
```
*(Valeurs possibles pour `result` : `MATCH`, `MISMATCH`, `UNCERTAIN`, `EXPIRED_DATE`)*

### `shop.rating_updated`
* **Rôle :** Diffuse la nouvelle note moyenne calculée après la publication d'un avis client.
* **Consommateurs :** MS1 (profil shop), MS2 (snapshot catalogue).
* **Payload :**
```json
{
  "shopId": "uuid",
  "averageRating": 4.65,
  "totalReviews": 38
}
```

---

## 6. Endpoints internes de recovery (MS3)

Ces endpoints permettent aux consumers de rattraper un événement `reservation.picked_up`
manqué (pas d'outbox pour l'instant). Ils sont **internes** :

* **Jamais exposés via Traefik.** MS3 ne déclare que `/api/reservations` dans ses
  préfixes Traefik ; le router est monté sur `/internal`.
* **Auth :** header `X-Internal-Api-Key: <INTERNAL_API_KEY>` (même secret partagé
  que les routes `/internal` de MS2). Clé absente/invalide ⇒ `403`.
* **Dates :** ISO 8601 UTC avec suffixe `Z` (ex: `2026-12-08T18:45:00.000Z`).
* **Pagination :** `limit` par défaut `50`, maximum `100`. Pagination par
  **cursor stable** encodant `(completedAt, reservationId)` en base64url :
  deux réservations partageant le même timestamp ne peuvent pas être sautées.
  Ordre croissant sur `(pickedUpAt, id)`. Réutiliser `pagination.nextCursor`
  comme prochain `cursor`. `nextCursor = null` ⇒ fin de la liste.
* `since` reste accepté pour compatibilité (déprécié) ; préférer `cursor`.

### `GET /internal/reservations/picked-up?limit=<1..100>&cursor=<opaque>`

```json
{
  "data": [
    {
      "reservationId": "uuid",
      "customerId": "uuid",
      "customerEmail": "client@example.com",
      "customerName": "Karim Benali",
      "shopId": "uuid",
      "offerId": "uuid",
      "quantity": 2,
      "completedAt": "2026-12-08T18:45:00.000Z"
    }
  ],
  "pagination": {
    "limit": 50,
    "nextCursor": "MjAyNi0xMi0wOFQxODo0NTowMC4wMDBafHV1aWQ=",
    "hasMore": false
  }
}
```

* Sans `cursor` ⇒ retourne depuis le début (ordre chronologique).
* `cursor` invalide ⇒ `400 { "error": "INVALID_CURSOR" }`.
* `since` invalide (legacy) ⇒ `400 { "error": "INVALID_SINCE" }`.
* Le cursor est **opaque** : le consumer doit le renvoyer tel quel.
  Format interne : `base64url("<completedAt ISO8601>|<reservationId>")`.

### `POST /internal/reservations/:id/republish`

Republie `reservation.picked_up` avec **exactement le même `eventId`** (UUIDv5),
ce qui permet au `ProcessedEvent` du consumer de dédupliquer sans risque.

```json
{
  "eventId": "uuid-v5",
  "type": "reservation.picked_up",
  "occurredAt": "2026-12-08T19:00:00.000Z",
  "published": true
}
```

* Réservation inexistante ⇒ `404`.
* Réservation non `PICKED_UP` ⇒ `400`.

---

## 7. Récapitulatif des guarantees actuelles
| Aspect | État |
|---|---|
| eventId déterministe (UUIDv5) | ✅ MS3 `reservation.*` |
| Payload `quantity` + `completedAt` | ✅ MS3 `picked_up` |
| Suspension persistée + réactivation | ✅ MS3 (`shop_suspensions`) |
| Annulation sur `offer.expired` | ✅ MS3 consomme l'événement |
| Annulation sur `offer.hidden` / `offer.rejected` | ✅ MS3 consomme (émetteur : MS2) |
| No-show uniquement si client fautif | ✅ MS3 |
| Backfill / republish manuel | ✅ endpoints internes MS3 |
| Outbox transactionnel + publisher confirms | ⏳ phase suivante |
