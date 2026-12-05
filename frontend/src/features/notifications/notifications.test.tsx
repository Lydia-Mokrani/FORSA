import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';

vi.mock('../auth/services/authService', () => ({
  authFetch: vi.fn(),
  getAccessToken: vi.fn(() => 'access-token'),
  getStoredRefreshToken: vi.fn(() => 'refresh-token'),
  getCurrentUser: vi.fn(async () => ({
    id: 'user-1',
    phoneE164: '+213000000000',
    roles: ['CUSTOMER'],
    activeMode: 'customer',
    status: 'ACTIVE',
  })),
}));

import { authFetch } from '../auth/services/authService';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './api';
import {
  createPollingNotificationSource,
  NotificationsProvider,
  useNotifications,
} from './NotificationsProvider';
import { NotificationBell } from './NotificationBell';
import { NotificationsPage } from '../profile/NotificationsPage';
import type { Notification } from './types';

const jsonResponse = (body: unknown, ok = true, status = 200): Response =>
  ({ ok, status, json: async () => body }) as Response;

const makeNotification = (overrides: Partial<Notification> = {}): Notification => ({
  id: 'n1',
  type: 'reservation.created',
  title: 'Réservation confirmée',
  body: 'Votre réservation a bien été confirmée.',
  data: null,
  channel: 'IN_APP',
  status: 'SENT',
  attempts: 1,
  lastError: null,
  readAt: null,
  createdAt: '2026-12-04T10:00:00.000Z',
  sentAt: '2026-12-04T10:00:01.000Z',
  ...overrides,
});

const unreadItem = makeNotification();
const readItem = makeNotification({
  id: 'n2',
  type: 'merchant.approved',
  title: 'Bienvenue',
  readAt: '2026-12-04T11:00:00.000Z',
});

const summary = {
  items: [unreadItem, readItem],
  page: 1,
  limit: 8,
  total: 2,
  unreadCount: 1,
};
const allPage = {
  items: [unreadItem, readItem],
  page: 1,
  limit: 20,
  total: 2,
  unreadCount: 1,
};
const unreadPage = {
  items: [unreadItem],
  page: 1,
  limit: 20,
  total: 1,
  unreadCount: 1,
};

const noopSource = { subscribe: () => () => {} };

const mockDefaultApi = () => {
  vi.mocked(authFetch).mockImplementation(async (url: string) => {
    const parsed = new URL(url, 'http://localhost');
    if (parsed.pathname === '/api/notifications') {
      const limit = Number(parsed.searchParams.get('limit') ?? '20');
      const unread = parsed.searchParams.get('unread') === 'true';
      if (limit === 8) return jsonResponse(summary);
      return jsonResponse(unread ? unreadPage : allPage);
    }
    if (parsed.pathname === '/api/notifications/read-all') {
      return jsonResponse({ updated: 1 });
    }
    if (parsed.pathname.endsWith('/read')) {
      const id = parsed.pathname.split('/')[3];
      const item = [unreadItem, readItem].find((n) => n.id === id) ?? unreadItem;
      return jsonResponse({ notification: { ...item, readAt: new Date().toISOString() } });
    }
    return jsonResponse({});
  });
};

beforeEach(() => {
  vi.mocked(authFetch).mockReset();
  mockDefaultApi();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('API client notifications', () => {
  it('liste les notifications avec page, limit et filtre unread', async () => {
    const data = await listNotifications({ page: 2, limit: 5, unread: true });

    expect(authFetch).toHaveBeenCalledWith(
      '/api/notifications?page=2&limit=5&unread=true'
    );
    expect(data.total).toBe(1);
    expect(data.unreadCount).toBe(1);
  });

  it('remonte le message d’erreur renvoyé par MS5', async () => {
    vi.mocked(authFetch).mockResolvedValueOnce(
      jsonResponse({ error: { message: 'Accès refusé' } }, false, 403)
    );

    await expect(listNotifications()).rejects.toMatchObject({
      message: 'Accès refusé',
      status: 403,
    });
  });

  it('marque une notification comme lue', async () => {
    const notification = await markNotificationRead('n1');

    expect(authFetch).toHaveBeenCalledWith(
      '/api/notifications/n1/read',
      expect.objectContaining({ method: 'PATCH' })
    );
    expect(notification.id).toBe('n1');
  });

  it('marque toutes les notifications comme lues', async () => {
    const updated = await markAllNotificationsRead();

    expect(authFetch).toHaveBeenCalledWith(
      '/api/notifications/read-all',
      expect.objectContaining({ method: 'POST' })
    );
    expect(updated).toBe(1);
  });
});

describe('NotificationsProvider', () => {
  const unreadProbe = () => screen.getByTestId('unread').textContent;

  const Probe: React.FC = () => {
    const { unreadCount, total, recent, markAllRead } = useNotifications();
    return (
      <div>
        <span data-testid="unread">{unreadCount}</span>
        <span data-testid="total">{total}</span>
        <span data-testid="first-title">{recent[0]?.title ?? ''}</span>
        <button type="button" onClick={() => void markAllRead()}>
          tout-lu
        </button>
      </div>
    );
  };

  it('initialise le badge et les notifications récentes depuis l’API', async () => {
    render(
      <NotificationsProvider source={noopSource}>
        <Probe />
      </NotificationsProvider>
    );

    await waitFor(() => expect(unreadProbe()).toBe('1'));
    expect(screen.getByTestId('total').textContent).toBe('2');
    expect(screen.getByTestId('first-title').textContent).toBe('Réservation confirmée');
  });

  it('rafraîchit les compteurs quand la source notifie un changement', async () => {
    let onChange: (() => void) | null = null;
    const source = {
      subscribe: (callback: () => void) => {
        onChange = callback;
        return () => {
          onChange = null;
        };
      },
    };

    render(
      <NotificationsProvider source={source}>
        <Probe />
      </NotificationsProvider>
    );
    await waitFor(() => expect(unreadProbe()).toBe('1'));

    vi.mocked(authFetch).mockResolvedValueOnce(
      jsonResponse({ ...summary, unreadCount: 0 })
    );
    act(() => {
      onChange?.();
    });

    await waitFor(() => expect(unreadProbe()).toBe('0'));
  });

  it('remet le badge à zéro quand tout est marqué comme lu', async () => {
    render(
      <NotificationsProvider source={noopSource}>
        <Probe />
      </NotificationsProvider>
    );
    await waitFor(() => expect(unreadProbe()).toBe('1'));

    fireEvent.click(screen.getByText('tout-lu'));

    await waitFor(() => expect(unreadProbe()).toBe('0'));
    expect(authFetch).toHaveBeenCalledWith(
      '/api/notifications/read-all',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('ne fait aucun appel quand aucune session n’est disponible', async () => {
    const authService = await import('../auth/services/authService');
    vi.mocked(authService.getAccessToken).mockReturnValueOnce(null);
    vi.mocked(authService.getStoredRefreshToken).mockReturnValueOnce(null);

    render(
      <NotificationsProvider source={noopSource}>
        <Probe />
      </NotificationsProvider>
    );

    await waitFor(() => expect(unreadProbe()).toBe('0'));
    expect(authFetch).not.toHaveBeenCalled();
  });
});

describe('Source de polling', () => {
  it('notifie toutes les 45 secondes et se désabonne correctement', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const source = createPollingNotificationSource();
    const unsubscribe = source.subscribe(onChange);

    vi.advanceTimersByTime(44_999);
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
    vi.advanceTimersByTime(45_000);
    expect(onChange).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });
});

describe('NotificationBell', () => {
  const renderBell = () =>
    render(
      <MemoryRouter>
        <NotificationsProvider source={noopSource}>
          <NotificationBell />
        </NotificationsProvider>
      </MemoryRouter>
    );

  it('affiche le badge et le menu déroulant des dernières notifications', async () => {
    renderBell();

    const bell = await screen.findByLabelText('Notifications (1)');
    fireEvent.click(bell);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Réservation confirmée')).toBeTruthy();
    expect(screen.getByText('Voir toutes les notifications')).toBeTruthy();
  });

  it('marque une notification comme lue au clic', async () => {
    renderBell();

    fireEvent.click(await screen.findByLabelText('Notifications (1)'));
    fireEvent.click(screen.getByText('Réservation confirmée'));

    await waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith(
        '/api/notifications/n1/read',
        expect.objectContaining({ method: 'PATCH' })
      )
    );
  });

  it('passe le menu en RTL quand la langue arabe est choisie', async () => {
    renderBell();

    fireEvent.click(await screen.findByLabelText('Notifications (1)'));
    fireEvent.click(screen.getByRole('button', { name: 'ar' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('dir')).toBe('rtl');
    expect(screen.getByText('أحدث الإشعارات')).toBeTruthy();
  });
});

describe('NotificationsPage', () => {
  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsProvider source={noopSource}>
          <NotificationsPage />
        </NotificationsProvider>
      </MemoryRouter>
    );

  it('charge et affiche les notifications in-app', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByText('Réservation confirmée')).toBeTruthy());
    expect(screen.getByText('Bienvenue')).toBeTruthy();
    expect(screen.getByText('Toutes (2)')).toBeTruthy();
    expect(screen.getByText('Non lues (1)')).toBeTruthy();
  });

  it('applique le filtre serveur unread=true sur l’onglet Non lues', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Réservation confirmée')).toBeTruthy());
    vi.mocked(authFetch).mockClear();

    fireEvent.click(screen.getByText('Non lues (1)'));

    await waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith('/api/notifications?page=1&limit=20&unread=true')
    );
  });

  it('marque une notification comme lue au clic', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Réservation confirmée')).toBeTruthy());

    fireEvent.click(screen.getByText('Réservation confirmée'));

    await waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith(
        '/api/notifications/n1/read',
        expect.objectContaining({ method: 'PATCH' })
      )
    );
  });

  it('marque tout comme lu depuis l’en-tête', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText('Tout marquer comme lu')).toBeTruthy());

    fireEvent.click(screen.getByText('Tout marquer comme lu'));

    await waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith(
        '/api/notifications/read-all',
        expect.objectContaining({ method: 'POST' })
      )
    );
  });

  it('affiche l’erreur et permet de réessayer', async () => {
    let attempts = 0;
    vi.mocked(authFetch).mockImplementation(async (url: string) => {
      const parsed = new URL(url, 'http://localhost');
      if (parsed.pathname === '/api/notifications') {
        const limit = Number(parsed.searchParams.get('limit') ?? '20');
        if (limit === 8) return jsonResponse(summary);
        attempts += 1;
        if (attempts === 1) throw new Error('Réseau indisponible');
        return jsonResponse(allPage);
      }
      return jsonResponse({});
    });

    renderPage();

    await waitFor(() => expect(screen.getByText('Réseau indisponible')).toBeTruthy());
    fireEvent.click(screen.getByText('Réessayer'));

    await waitFor(() => expect(screen.getByText('Réservation confirmée')).toBeTruthy());
  });
});
