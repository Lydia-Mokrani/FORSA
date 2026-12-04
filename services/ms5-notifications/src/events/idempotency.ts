import { prisma } from '../config/prisma';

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
