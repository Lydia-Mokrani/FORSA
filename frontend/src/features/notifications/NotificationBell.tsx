// frontend/src/features/notifications/NotificationBell.tsx
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Loader2 } from 'lucide-react';
import { useNotifications } from './NotificationsProvider';
import { NotificationIcon } from './NotificationIcon';
import { formatRelativeTime, type NotificationLocale } from './i18n';
import type { Notification } from './types';

interface NotificationBellProps {
  className?: string;
  iconClassName?: string;
  align?: 'left' | 'right';
}

const LOCALES: NotificationLocale[] = ['fr', 'ar'];

export const NotificationBell: React.FC<NotificationBellProps> = ({
  className = '',
  iconClassName = 'size-[22px]',
  align = 'right',
}) => {
  const {
    recent,
    unreadCount,
    loading,
    error,
    locale,
    dir,
    setLocale,
    t,
    refresh,
    markRead,
    markAllRead,
  } = useNotifications();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void refresh();
  };

  const goToNotifications = () => {
    setOpen(false);
    navigate('/notifications');
  };

  const handleSelect = async (notification: Notification) => {
    setOpen(false);
    if (!notification.readAt) await markRead(notification.id);
    navigate('/notifications');
  };

  const label =
    unreadCount > 0 ? `${t('bellLabel')} (${unreadCount})` : t('bellLabel');

  return (
    <div className="relative inline-flex" ref={containerRef}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={`relative flex items-center justify-center cursor-pointer ${className}`}
      >
        <Bell className={iconClassName} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#17664e] px-1 text-[10px] font-bold leading-none text-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('title')}
          dir={dir}
          className={`absolute top-[calc(100%+10px)] z-50 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[20px] border border-[#dbf0dd] bg-white text-[#0b2c25] shadow-xl ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#ebeee1] px-4 py-3">
            <h3 className="text-sm font-semibold">{t('recentTitle')}</h3>
            <div className="flex items-center gap-1" aria-label={t('language')}>
              {LOCALES.map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={locale === code}
                  onClick={() => setLocale(code)}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase transition cursor-pointer ${
                    locale === code
                      ? 'bg-[#0b2c25] text-white'
                      : 'text-[#0b2c25]/60 hover:bg-stone-100'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[320px] overflow-y-auto">
            {loading && recent.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-[#0b2c25]/60">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{t('loading')}</span>
              </div>
            ) : error && recent.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-xs text-[#b3261e]">{error}</p>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="mt-3 rounded-full border border-[#0b2c25] px-3 py-1 text-[11px] font-semibold hover:bg-[#0b2c25]/5 cursor-pointer"
                >
                  {t('retry')}
                </button>
              </div>
            ) : recent.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[#0b2c25]/60">
                {t('noRecent')}
              </p>
            ) : (
              <ul className="divide-y divide-[#ebeee1]">
                {recent.map((notification) => (
                  <li key={notification.id}>
                    <button
                      type="button"
                      onClick={() => void handleSelect(notification)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-start transition hover:bg-[#fffaf0] cursor-pointer ${
                        notification.readAt ? '' : 'bg-[#eef7ec]/40'
                      }`}
                    >
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-[#235347]/30 bg-[#eef7ec] text-[#17664e]">
                        <NotificationIcon type={notification.type} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold">
                            {notification.title}
                          </span>
                          {!notification.readAt && (
                            <span className="size-1.5 shrink-0 rounded-full bg-[#17664e]" />
                          )}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[11px] text-[#0b2c25]/70">
                          {notification.body}
                        </span>
                        <span className="mt-1 block text-[10px] text-[#0b2c25]/50">
                          {formatRelativeTime(notification.createdAt, locale)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-[#ebeee1] px-4 py-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="mb-1 w-full rounded-full py-1.5 text-[11px] font-semibold text-[#17664e] hover:bg-[#eef7ec] cursor-pointer"
              >
                {t('markAllRead')}
              </button>
            )}
            <button
              type="button"
              onClick={goToNotifications}
              className="w-full rounded-full py-1.5 text-[11px] font-semibold text-[#0b2c25] hover:bg-stone-100 cursor-pointer"
            >
              {t('viewAll')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
