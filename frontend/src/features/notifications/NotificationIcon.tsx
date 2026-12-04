// frontend/src/features/notifications/NotificationIcon.tsx
import React from 'react';
import { Bell, CalendarCheck, ShoppingBag, Sparkles } from 'lucide-react';

interface NotificationIconProps {
  type: string;
  className?: string;
}

/** Icône dérivée du routing key MS5 (reservation.*, offer.*, merchant.*). */
export const NotificationIcon: React.FC<NotificationIconProps> = ({
  type,
  className = 'size-5',
}) => {
  if (type.startsWith('reservation')) {
    return <CalendarCheck className={className} aria-hidden="true" />;
  }
  if (type.startsWith('offer')) {
    return <ShoppingBag className={className} aria-hidden="true" />;
  }
  if (type.startsWith('merchant')) {
    return <Sparkles className={className} aria-hidden="true" />;
  }
  return <Bell className={className} aria-hidden="true" />;
};
