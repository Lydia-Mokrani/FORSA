import crypto from 'crypto';

export interface RoutedEvent {
  eventId?: string;
  type?: string;
  name?: string;
  occurredAt?: string;
  payload?: unknown;
  data?: unknown;
}

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      sorted[key] = normalize(source[key]);
    }
    return sorted;
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(normalize(value));
}

/**
 * Clé d'idempotence persistante : eventId de l'enveloppe, sinon dérivée de
 * manière déterministe à partir du routing key et du payload.
 */
export function resolveEventKey(event: RoutedEvent): string {
  if (event.eventId) {
    return event.eventId;
  }

  const type = event.type || event.name || 'unknown';
  const payload = event.payload ?? event.data ?? {};
  const digest = crypto
    .createHash('sha256')
    .update(`${type}:${stableStringify(payload)}`)
    .digest('hex');

  return `derived:${digest}`;
}

const MERCHANT_DECISION_TIMESTAMP_FIELDS: Record<string, string> = {
  'merchant.approved': 'decidedAt',
  'merchant.rejected': 'decidedAt',
  'merchant.suspended': 'suspendedAt',
  'merchant.reactivated': 'reactivatedAt',
};

/**
 * MS1 et MS4 peuvent publier la même décision avec des eventId différents.
 * Pour ces événements, la clé métier (routing key + shopId + horodatage propre
 * à l'événement) garantit une seule notification par décision réelle.
 */
export function resolveBusinessEventKey(event: RoutedEvent): string {
  const type = event.type || event.name || '';
  const payload = (event.payload ?? event.data) as Record<string, unknown> | undefined;
  const timestampField = MERCHANT_DECISION_TIMESTAMP_FIELDS[type];

  if (timestampField && payload && typeof payload.shopId === 'string') {
    const decisionAt = payload[timestampField] ?? event.occurredAt;

    if (typeof decisionAt === 'string' && decisionAt.length > 0) {
      return `business:${type}:${payload.shopId}:${decisionAt}`;
    }
  }

  return resolveEventKey(event);
}
