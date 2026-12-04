import { z } from 'zod';
import type { EventEnvelope } from '@forsa/common';
import type { Prisma } from '../generated/prisma';
import type { EmailTemplate } from '../email-sender/email.interface';
import { config } from '../config/env';
import { eventBus } from '../services/event-bus';
import { resolveBusinessEventKey } from './event-key';
import { runOnce } from './idempotency';
import {
  MERCHANT_EVENTS,
  OFFER_EVENTS,
  QUEUE_MERCHANTS,
  QUEUE_OFFERS,
  QUEUE_RESERVATIONS,
  RESERVATION_EVENTS,
} from './queues';
import {
  MessageData,
  NotificationKind,
  renderNotificationText,
} from '../notifications/messages';

const uuid = z.string().uuid();

const reservationSchema = z.object({
  reservationId: uuid,
  customerId: uuid,
  shopId: uuid,
  offerId: uuid,
  quantity: z.number().int().positive().optional(),
  code: z.string().min(1).optional(),
});

const merchantSchema = z
  .object({
    shopId: uuid,
    userId: uuid.optional(),
    merchantId: uuid.optional(),
    reason: z.string().optional(),
    decidedAt: z.string().optional(),
    suspendedAt: z.string().optional(),
    reactivatedAt: z.string().optional(),
  })
  .refine((data) => Boolean(data.userId || data.merchantId), {
    message: 'userId ou merchantId requis.',
  });

const offerSchema = z.object({
  offerId: uuid,
  shopId: uuid.optional(),
  verifiedDate: z.string().optional(),
  rejectionReason: z.string().optional(),
});

const contactSelect = { userId: true, email: true } as const;
const shopSelect = { shopId: true, userId: true, name: true } as const;

function parsePayload<T>(schema: z.ZodType<T>, event: EventEnvelope, type: string): T {
  const result = schema.safeParse(event.payload ?? event.data);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Payload invalide pour ${type} (champs: ${fields}).`);
  }
  return result.data;
}

function eventType(event: EventEnvelope): string {
  const type = event.type || event.name;
  if (!type) {
    throw new Error('Événement sans routing key.');
  }
  return type;
}

function resolveLocale(event: EventEnvelope): string {
  const payload = (event.payload ?? event.data) as Record<string, unknown> | undefined;
  const value = payload?.locale;
  return typeof value === 'string' && value.length > 0 ? value : config.emailDefaultLocale;
}

function compactData(input: Record<string, unknown>): Prisma.InputJsonObject {
  const entries = Object.entries(input).filter(([, value]) => value !== undefined && value !== null);
  return Object.fromEntries(entries) as Prisma.InputJsonObject;
}

function warnMissingContact(type: string, userId: string): void {
  console.warn(
    `[Notifications] Contact introuvable ou sans e-mail (event=${type}, userId=${userId}) — e-mail ignoré.`
  );
}

function makeInApp(
  userId: string,
  type: string,
  kind: NotificationKind,
  vars: MessageData,
  locale: string,
  now: Date
) {
  const text = renderNotificationText(kind, vars, locale);
  return {
    userId,
    type,
    title: text.title,
    body: text.body,
    data: compactData({ ...vars, locale }),
    channel: 'IN_APP' as const,
    status: 'SENT' as const,
    attempts: 0,
    sentAt: now,
    nextAttemptAt: null,
  };
}

function makeEmail(
  userId: string,
  type: string,
  kind: NotificationKind,
  template: EmailTemplate,
  vars: MessageData,
  locale: string,
  now: Date
) {
  const text = renderNotificationText(kind, vars, locale);
  return {
    userId,
    type,
    title: text.title,
    body: text.body,
    data: compactData({ ...vars, locale }),
    channel: 'EMAIL' as const,
    status: 'QUEUED' as const,
    template,
    attempts: 0,
    sentAt: null,
    nextAttemptAt: now,
  };
}

const RESERVATION_KINDS: Record<string, NotificationKind> = {
  'reservation.created': 'reservation-created-customer',
  'reservation.accepted': 'reservation-accepted',
  'reservation.refused': 'reservation-refused',
  'reservation.cancelled': 'reservation-cancelled-customer',
  'reservation.picked_up': 'reservation-picked-up',
  'reservation.expired': 'reservation-expired',
};

const RESERVATION_TEMPLATES: Record<string, EmailTemplate> = {
  'reservation.created': 'reservation-created',
  'reservation.accepted': 'reservation-accepted',
  'reservation.refused': 'reservation-refused',
  'reservation.cancelled': 'reservation-cancelled',
  'reservation.picked_up': 'reservation-picked-up',
  'reservation.expired': 'reservation-expired',
};

const MERCHANT_KINDS: Record<string, NotificationKind> = {
  'merchant.approved': 'merchant-approved',
  'merchant.rejected': 'merchant-rejected',
  'merchant.suspended': 'merchant-suspended',
  'merchant.reactivated': 'merchant-reactivated',
};

const MERCHANT_TEMPLATES: Record<string, EmailTemplate> = {
  'merchant.approved': 'merchant-approved',
  'merchant.rejected': 'merchant-rejected',
  'merchant.suspended': 'merchant-suspended',
  'merchant.reactivated': 'merchant-reactivated',
};

const OFFER_KINDS: Record<string, NotificationKind> = {
  'offer.date_verified': 'offer-date-verified',
  'offer.manual_review': 'offer-manual-review',
  'offer.date_verified.rejected': 'offer-date-rejected',
};

const OFFER_TEMPLATES: Record<string, EmailTemplate> = {
  'offer.date_verified': 'offer-date-verified',
  'offer.manual_review': 'offer-manual-review',
  'offer.date_verified.rejected': 'offer-date-rejected',
};

type Row = ReturnType<typeof makeInApp> | ReturnType<typeof makeEmail>;

async function persist(
  tx: Prisma.TransactionClient,
  rows: Row[]
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  await tx.notification.createMany({ data: rows });
}

/**
 * reservation.* → client via contacts ; reservation.created et
 * reservation.cancelled notifient aussi le commerçant via shops.
 *
 * TODO(ms5): rappel de retrait non implémenté — reservation.created ne
 * contient pas de pickupDeadline.
 */
export async function handleReservationEvent(event: EventEnvelope): Promise<void> {
  const type = eventType(event);
  const payload = parsePayload(reservationSchema, event, type);
  const locale = resolveLocale(event);
  const kind = RESERVATION_KINDS[type];
  const template = RESERVATION_TEMPLATES[type];
  if (!kind || !template) {
    throw new Error(`Événement réservation non supporté: ${type}`);
  }

  await runOnce(resolveBusinessEventKey(event), async (tx) => {
    const now = new Date();
    const shop = await tx.shop.findUnique({
      where: { shopId: payload.shopId },
      select: shopSelect,
    });
    const customerContact = await tx.contact.findUnique({
      where: { userId: payload.customerId },
      select: contactSelect,
    });

    const baseVars: MessageData = {
      reservationId: payload.reservationId,
      offerId: payload.offerId,
      shopName: shop?.name,
      quantity: payload.quantity,
    };
    const customerVars: MessageData = { ...baseVars, code: payload.code };
    const rows: Row[] = [
      makeInApp(payload.customerId, type, kind, customerVars, locale, now),
    ];

    if (customerContact?.email) {
      rows.push(
        makeEmail(payload.customerId, type, kind, template, customerVars, locale, now)
      );
    } else {
      warnMissingContact(type, payload.customerId);
    }

    if (type === 'reservation.created' || type === 'reservation.cancelled') {
      if (shop) {
        const merchantKind: NotificationKind =
          type === 'reservation.created'
            ? 'reservation-created-merchant'
            : 'reservation-cancelled-merchant';
        const merchantTemplate: EmailTemplate =
          type === 'reservation.created'
            ? 'merchant-reservation-created'
            : 'merchant-reservation-cancelled';

        const merchantContact = await tx.contact.findUnique({
          where: { userId: shop.userId },
          select: contactSelect,
        });

        // Le commerçant ne reçoit jamais le code de retrait du client.
        rows.push(makeInApp(shop.userId, type, merchantKind, baseVars, locale, now));
        if (merchantContact?.email) {
          rows.push(
            makeEmail(
              shop.userId,
              type,
              merchantKind,
              merchantTemplate,
              baseVars,
              locale,
              now
            )
          );
        } else {
          warnMissingContact(type, shop.userId);
        }
      } else {
        console.warn(
          `[Notifications] Boutique introuvable (event=${type}, shopId=${payload.shopId}) — notification commerçant ignorée.`
        );
      }
    }

    await persist(tx, rows);
  });
}

/**
 * merchant.* → propriétaire (userId/merchantId du payload).
 */
export async function handleMerchantEvent(event: EventEnvelope): Promise<void> {
  const type = eventType(event);
  const payload = parsePayload(merchantSchema, event, type);
  const locale = resolveLocale(event);
  const kind = MERCHANT_KINDS[type];
  const template = MERCHANT_TEMPLATES[type];
  const userId = payload.userId ?? payload.merchantId;
  if (!kind || !template || !userId) {
    throw new Error(`Événement commerçant non supporté: ${type}`);
  }

  await runOnce(resolveBusinessEventKey(event), async (tx) => {
    const now = new Date();
    const shop = await tx.shop.findUnique({
      where: { shopId: payload.shopId },
      select: shopSelect,
    });
    const contact = await tx.contact.findUnique({
      where: { userId },
      select: contactSelect,
    });

    const vars: MessageData = { shopName: shop?.name, reason: payload.reason };
    const rows: Row[] = [makeInApp(userId, type, kind, vars, locale, now)];

    if (contact?.email) {
      rows.push(makeEmail(userId, type, kind, template, vars, locale, now));
    } else {
      warnMissingContact(type, userId);
    }

    await persist(tx, rows);
  });
}

/**
 * offer.* → propriétaire de la boutique (shopId → shops.user_id).
 */
export async function handleOfferEvent(event: EventEnvelope): Promise<void> {
  const type = eventType(event);
  const payload = parsePayload(offerSchema, event, type);
  const locale = resolveLocale(event);
  const kind = OFFER_KINDS[type];
  const template = OFFER_TEMPLATES[type];
  if (!kind || !template) {
    throw new Error(`Événement offre non supporté: ${type}`);
  }

  await runOnce(resolveBusinessEventKey(event), async (tx) => {
    const now = new Date();
    const shop = payload.shopId
      ? await tx.shop.findUnique({ where: { shopId: payload.shopId }, select: shopSelect })
      : null;

    if (!shop) {
      console.warn(
        `[Notifications] Boutique introuvable (event=${type}, shopId=${payload.shopId ?? 'absent'}) — notification offre ignorée.`
      );
      return;
    }

    const contact = await tx.contact.findUnique({
      where: { userId: shop.userId },
      select: contactSelect,
    });
    const vars: MessageData = {
      offerId: payload.offerId,
      shopName: shop.name,
      verifiedDate: payload.verifiedDate,
      reason: payload.rejectionReason,
    };
    const rows: Row[] = [makeInApp(shop.userId, type, kind, vars, locale, now)];

    if (contact?.email) {
      rows.push(makeEmail(shop.userId, type, kind, template, vars, locale, now));
    } else {
      warnMissingContact(type, shop.userId);
    }

    await persist(tx, rows);
  });
}

export async function initBusinessEventSubscriptions(): Promise<void> {
  await eventBus.subscribe([...RESERVATION_EVENTS], handleReservationEvent, QUEUE_RESERVATIONS);
  await eventBus.subscribe([...MERCHANT_EVENTS], handleMerchantEvent, QUEUE_MERCHANTS);
  await eventBus.subscribe([...OFFER_EVENTS], handleOfferEvent, QUEUE_OFFERS);

  console.log(
    `[Notifications] 📥 Files prêtes: ${QUEUE_RESERVATIONS}, ${QUEUE_MERCHANTS}, ${QUEUE_OFFERS}.`
  );
}
