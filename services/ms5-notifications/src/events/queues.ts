/**
 * Files durables MS5. Les bindings sont des routing keys exactes, déclarées
 * au démarrage via eventBus.subscribe (assertQueue durable + DLX).
 */
export const QUEUE_USER_REGISTERED = 'q.ms5-notifications.user.registered';
export const QUEUE_SHOP_CREATED = 'q.ms5-notifications.shop.created';
export const QUEUE_RESERVATIONS = 'q.ms5-notifications.reservations';
export const QUEUE_MERCHANTS = 'q.ms5-notifications.merchants';
export const QUEUE_OFFERS = 'q.ms5-notifications.offers';

export const RESERVATION_EVENTS = [
  'reservation.created',
  'reservation.accepted',
  'reservation.refused',
  'reservation.cancelled',
  'reservation.picked_up',
  'reservation.expired',
] as const;

export const MERCHANT_EVENTS = [
  'merchant.approved',
  'merchant.rejected',
  'merchant.suspended',
  'merchant.reactivated',
] as const;

export const OFFER_EVENTS = [
  'offer.date_verified',
  'offer.date_verified.rejected',
  'offer.manual_review',
] as const;
