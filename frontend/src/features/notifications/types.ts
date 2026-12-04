// frontend/src/features/notifications/types.ts
export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  channel: string;
  status: string;
  attempts: number;
  lastError: string | null;
  readAt: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface NotificationListResponse {
  items: Notification[];
  page: number;
  limit: number;
  total: number;
  unreadCount: number;
}

export interface NotificationQuery {
  page?: number;
  limit?: number;
  unread?: boolean;
}
