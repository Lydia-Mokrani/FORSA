// frontend/src/features/notifications/i18n.ts
export type NotificationLocale = 'fr' | 'ar';

export const NOTIFICATIONS_LOCALE_KEY = 'forsa_notifications_locale';

type Dictionary = Record<string, string>;

const FR: Dictionary = {
  title: 'Notifications',
  subtitle:
    'Restez informé des paniers disponibles, de vos réservations et des alertes anti-gaspi',
  backToProfile: '← Retour au profil',
  allTab: 'Toutes',
  unreadTab: 'Non lues',
  preferencesTab: 'Préférences',
  markAllRead: 'Tout marquer comme lu',
  emptyAll: 'Aucune notification',
  emptyUnread: 'Aucune notification non lue',
  emptyHint:
    'Vous recevrez ici les alertes concernant vos réservations et les paniers anti-gaspi près de chez vous.',
  loading: 'Chargement des notifications…',
  loadMore: 'Charger plus',
  errorLoad: 'Impossible de charger les notifications.',
  retry: 'Réessayer',
  bellLabel: 'Notifications',
  recentTitle: 'Notifications récentes',
  viewAll: 'Voir toutes les notifications',
  noRecent: 'Aucune notification pour le moment.',
  language: 'Langue',
  prefsTitle: 'Canaux de notification',
  prefsSubtitle: 'Choisissez comment et quand vous souhaitez être alerté',
  emailTitle: 'Notifications par e-mail',
  emailDesc:
    "Recevoir un e-mail lors de la confirmation d'une réservation ou de nouveautés",
  pushTitle: 'Alertes paniers proches',
  pushDesc:
    "Alertes instantanées dès qu'un commerce dans votre rayon publie un panier",
  telegramTitle: 'Rappels Telegram',
  telegramDesc: 'Recevez un rappel Telegram 1 heure avant la fin du créneau de retrait',
};

const AR: Dictionary = {
  title: 'الإشعارات',
  subtitle: 'ابقَ على اطلاع على السلال المتاحة وحجوزاتك وتنبيهات مكافحة الهدر',
  backToProfile: '← العودة إلى الملف الشخصي',
  allTab: 'الكل',
  unreadTab: 'غير المقروءة',
  preferencesTab: 'التفضيلات',
  markAllRead: 'تعليم الكل كمقروء',
  emptyAll: 'لا توجد إشعارات',
  emptyUnread: 'لا توجد إشعارات غير مقروءة',
  emptyHint: 'ستتلقى هنا تنبيهات حول حجوزاتك والسلال القريبة منك.',
  loading: 'جارٍ تحميل الإشعارات…',
  loadMore: 'تحميل المزيد',
  errorLoad: 'تعذر تحميل الإشعارات.',
  retry: 'إعادة المحاولة',
  bellLabel: 'الإشعارات',
  recentTitle: 'أحدث الإشعارات',
  viewAll: 'عرض كل الإشعارات',
  noRecent: 'لا توجد إشعارات حاليًا.',
  language: 'اللغة',
  prefsTitle: 'قنوات الإشعارات',
  prefsSubtitle: 'اختر كيف ومتى تريد أن يتم تنبيهك',
  emailTitle: 'إشعارات البريد الإلكتروني',
  emailDesc: 'استلام بريد إلكتروني عند تأكيد حجز أو عند وجود جديد',
  pushTitle: 'تنبيهات السلال القريبة',
  pushDesc: 'تنبيهات فورية عند نشر متجر في محيطك لسلة جديدة',
  telegramTitle: 'تذكيرات تيليغرام',
  telegramDesc: 'استلم تذكيرًا على تيليغرام قبل ساعة من نهاية فترة الاستلام',
};

const DICTIONARIES: Record<NotificationLocale, Dictionary> = { fr: FR, ar: AR };

export function translate(locale: NotificationLocale, key: string): string {
  return DICTIONARIES[locale][key] ?? DICTIONARIES.fr[key] ?? key;
}

export function notificationDirection(locale: NotificationLocale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function getStoredNotificationLocale(): NotificationLocale {
  try {
    return localStorage.getItem(NOTIFICATIONS_LOCALE_KEY) === 'ar' ? 'ar' : 'fr';
  } catch {
    return 'fr';
  }
}

export function setStoredNotificationLocale(locale: NotificationLocale): void {
  try {
    localStorage.setItem(NOTIFICATIONS_LOCALE_KEY, locale);
  } catch {
    // Stockage indisponible : la préférence reste en mémoire pour la session.
  }
}

export function formatRelativeTime(
  isoDate: string,
  locale: NotificationLocale,
  now: number = Date.now()
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = date.getTime() - now;
  const abs = Math.abs(diffMs);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  if (abs < MINUTE) return relative.format(0, 'minute');
  if (abs < HOUR) return relative.format(Math.round(diffMs / MINUTE), 'minute');
  if (abs < DAY) return relative.format(Math.round(diffMs / HOUR), 'hour');
  if (abs < 7 * DAY) return relative.format(Math.round(diffMs / DAY), 'day');

  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}
