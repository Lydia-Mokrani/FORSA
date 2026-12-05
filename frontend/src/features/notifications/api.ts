// frontend/src/features/notifications/api.ts
import { authFetch, getAccessToken, getStoredRefreshToken } from '../auth/services/authService';
import type { Notification, NotificationListResponse, NotificationQuery } from './types';

function buildQuery(params: NotificationQuery): string {
  const search = new URLSearchParams();
  if (params.page !== undefined) search.set('page', String(params.page));
  if (params.limit !== undefined) search.set('limit', String(params.limit));
  if (params.unread) search.set('unread', 'true');
  const query = search.toString();
  return query ? `?${query}` : '';
}

async function errorFromResponse(res: Response, fallback: string): Promise<Error> {
  let message = fallback;
  try {
    const body = await res.json();
    message = body?.error?.message || body?.message || fallback;
  } catch {
    // Réponse non-JSON : on garde le message par défaut.
  }
  const error = new Error(message) as Error & { status?: number };
  error.status = res.status;
  return error;
}

/** Un appel API doit-il être tenté ? (refresh token ou access token en mémoire) */
export function hasNotificationSession(): boolean {
  return Boolean(getAccessToken() || getStoredRefreshToken());
}

/** GET /api/notifications — uniquement les notifications in-app (MS5). */
export async function listNotifications(
  params: NotificationQuery = {}
): Promise<NotificationListResponse> {
  const res = await authFetch(`/api/notifications${buildQuery(params)}`);
  if (!res.ok) {
    throw await errorFromResponse(res, 'Impossible de charger les notifications.');
  }
  return res.json();
}

/** PATCH /api/notifications/:id/read */
export async function markNotificationRead(id: string): Promise<Notification> {
  const res = await authFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw await errorFromResponse(res, 'Impossible de marquer la notification comme lue.');
  }
  const data = await res.json();
  return data.notification;
}

/** POST /api/notifications/read-all — retourne le nombre de lignes mises à jour. */
export async function markAllNotificationsRead(): Promise<number> {
  const res = await authFetch('/api/notifications/read-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    throw await errorFromResponse(res, 'Impossible de marquer les notifications comme lues.');
  }
  const data = await res.json();
  return typeof data.updated === 'number' ? data.updated : 0;
}
