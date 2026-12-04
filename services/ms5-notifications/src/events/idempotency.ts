import { prisma } from '../config/prisma';
import type { Prisma } from '../generated/prisma';

export function isUniqueViolation(err: unknown): boolean {
  return !!err && typeof err === 'object' && (err as { code?: string }).code === 'P2002';
}

/**
 * Enregistre un événement comme traité. Retourne false si une autre exécution
 * l'a déjà enregistré (contrainte unique sur processed_events.event_id).
 */
export async function claimProcessedEvent(eventId: string): Promise<boolean> {
  try {
    await prisma.processedEvent.create({ data: { eventId } });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return false;
    }
    throw err;
  }
}

/**
 * Exécute le travail métier et l'enregistrement de l'événement dans la même
 * transaction. La clé n'est donc écrite que si tout le travail réussit.
 * Retourne null si l'événement est déjà traité.
 */
export async function runOnce<T>(
  eventId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T | null> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.processedEvent.create({ data: { eventId } });
      return work(tx);
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return null;
    }
    throw err;
  }
}
