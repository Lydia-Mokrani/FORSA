import { describe, it, expect, afterEach } from 'vitest';
import {
  NOTIFICATIONS_LOCALE_KEY,
  formatRelativeTime,
  getStoredNotificationLocale,
  notificationDirection,
  setStoredNotificationLocale,
  translate,
} from './i18n';

afterEach(() => {
  localStorage.clear();
});

describe('i18n notifications', () => {
  it('traduit les libellés en français et en arabe', () => {
    expect(translate('fr', 'title')).toBe('Notifications');
    expect(translate('ar', 'title')).toBe('الإشعارات');
  });

  it('retombe sur le français pour une clé inconnue', () => {
    expect(translate('ar', 'unknown-key')).toBe('unknown-key');
  });

  it('applique le sens RTL uniquement en arabe', () => {
    expect(notificationDirection('fr')).toBe('ltr');
    expect(notificationDirection('ar')).toBe('rtl');
  });

  it('mémorise la langue choisie', () => {
    expect(getStoredNotificationLocale()).toBe('fr');

    setStoredNotificationLocale('ar');

    expect(localStorage.getItem(NOTIFICATIONS_LOCALE_KEY)).toBe('ar');
    expect(getStoredNotificationLocale()).toBe('ar');
  });

  it('formate une date proche en temps relatif', () => {
    const now = Date.parse('2026-12-05T10:00:00.000Z');
    const fiveMinutesAgo = '2026-12-05T09:55:00.000Z';

    expect(formatRelativeTime(fiveMinutesAgo, 'fr', now)).toMatch(/5 minutes/);
    expect(formatRelativeTime(fiveMinutesAgo, 'ar', now)).not.toBe('');
  });

  it('ignore une date invalide', () => {
    expect(formatRelativeTime('not-a-date', 'fr')).toBe('');
  });
});
