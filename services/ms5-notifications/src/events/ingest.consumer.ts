import { z } from 'zod';
import type { EventEnvelope } from '@forsa/common';
import { eventBus } from '../services/event-bus';
import { resolveEventKey } from './event-key';
import { runOnce } from './idempotency';
import { QUEUE_SHOP_CREATED, QUEUE_USER_REGISTERED } from './queues';

const userRegisteredSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email().nullable(),
  role: z.string().min(1),
  fullName: z.string().min(1).nullable().optional(),
});

const shopCreatedSchema = z
  .object({
    shopId: z.string().uuid(),
    userId: z.string().uuid().optional(),
    merchantId: z.string().uuid().optional(),
    name: z.string().min(1),
  })
  .refine((data) => Boolean(data.userId || data.merchantId), {
    message: 'userId ou merchantId requis.',
  });

function parsePayload<T>(schema: z.ZodType<T>, event: EventEnvelope, type: string): T {
  const result = schema.safeParse(event.payload ?? event.data);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Payload invalide pour ${type} (champs: ${fields}).`);
  }
  return result.data;
}

/**
 * user.registered → contacts (userId, email, fullName, role).
 */
export async function handleUserRegistered(event: EventEnvelope): Promise<void> {
  const data = parsePayload(userRegisteredSchema, event, 'user.registered');

  await runOnce(resolveEventKey(event), async (tx) => {
    const update: { email: string | null; role: string; fullName?: string | null } = {
      email: data.email,
      role: data.role,
    };
    if (data.fullName !== undefined) {
      update.fullName = data.fullName;
    }

    await tx.contact.upsert({
      where: { userId: data.userId },
      create: {
        userId: data.userId,
        email: data.email,
        fullName: data.fullName ?? null,
        role: data.role,
      },
      update,
    });
  });
}

/**
 * shop.created → shops (shopId, userId, name).
 */
export async function handleShopCreated(event: EventEnvelope): Promise<void> {
  const data = parsePayload(shopCreatedSchema, event, 'shop.created');
  const ownerId = data.userId ?? data.merchantId;
  if (!ownerId) {
    throw new Error('Payload invalide pour shop.created (propriétaire manquant).');
  }

  await runOnce(resolveEventKey(event), async (tx) => {
    await tx.shop.upsert({
      where: { shopId: data.shopId },
      create: { shopId: data.shopId, userId: ownerId, name: data.name },
      update: { userId: ownerId, name: data.name },
    });
  });
}

export async function initIngestSubscriptions(): Promise<void> {
  await eventBus.subscribe('user.registered', handleUserRegistered, QUEUE_USER_REGISTERED);
  await eventBus.subscribe('shop.created', handleShopCreated, QUEUE_SHOP_CREATED);

  console.log(
    `[Ingest] 📥 Consommateurs prêts sur ${QUEUE_USER_REGISTERED} et ${QUEUE_SHOP_CREATED}.`
  );
}
