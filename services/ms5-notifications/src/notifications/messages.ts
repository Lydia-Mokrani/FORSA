export type NotificationKind =
  | 'reservation-created-customer'
  | 'reservation-created-merchant'
  | 'reservation-accepted'
  | 'reservation-refused'
  | 'reservation-cancelled-customer'
  | 'reservation-cancelled-merchant'
  | 'reservation-picked-up'
  | 'reservation-expired'
  | 'merchant-approved'
  | 'merchant-rejected'
  | 'merchant-suspended'
  | 'merchant-reactivated'
  | 'offer-date-verified'
  | 'offer-manual-review'
  | 'offer-date-rejected';

export interface MessageData {
  reservationId?: string;
  offerId?: string;
  shopName?: string;
  code?: string;
  quantity?: number;
  reason?: string;
  verifiedDate?: string;
}

function shopSuffixFr(shopName?: string): string {
  return shopName ? ` chez ${shopName}` : '';
}

function shopSuffixAr(shopName?: string): string {
  return shopName ? ` لدى ${shopName}` : '';
}

/**
 * Titres et corps IN_APP, en français ou en arabe selon la locale.
 */
export function renderNotificationText(
  kind: NotificationKind,
  data: MessageData,
  locale: string
): { title: string; body: string } {
  const isAr = locale.startsWith('ar');
  const reservation = data.reservationId ?? '';
  const offer = data.offerId ?? '';

  switch (kind) {
    case 'reservation-created-customer':
      return isAr
        ? {
            title: 'تم تأكيد الحجز',
            body: `حجزك ${reservation}${shopSuffixAr(data.shopName)} مؤكد. رمز الاستلام: ${data.code ?? ''}.`,
          }
        : {
            title: 'Réservation confirmée',
            body: `Votre réservation ${reservation}${shopSuffixFr(data.shopName)} est confirmée. Code de retrait : ${data.code ?? ''}.`,
          };

    case 'reservation-created-merchant':
      return isAr
        ? {
            title: 'حجز جديد',
            body: `تلقيت حجزاً جديداً ${reservation} على العرض ${offer}${data.quantity != null ? ` بكمية ${data.quantity}` : ''}.`,
          }
        : {
            title: 'Nouvelle réservation',
            body: `Vous avez reçu la réservation ${reservation} sur l'offre ${offer}${data.quantity != null ? ` (quantité ${data.quantity})` : ''}.`,
          };

    case 'reservation-accepted':
      return isAr
        ? {
            title: 'تم قبول الحجز',
            body: `تم قبول حجزك ${reservation}${shopSuffixAr(data.shopName)} من طرف التاجر.`,
          }
        : {
            title: 'Réservation acceptée',
            body: `Votre réservation ${reservation}${shopSuffixFr(data.shopName)} a été acceptée par le commerçant.`,
          };

    case 'reservation-refused':
      return isAr
        ? {
            title: 'تم رفض الحجز',
            body: `تم رفض حجزك ${reservation}${shopSuffixAr(data.shopName)} من طرف التاجر.`,
          }
        : {
            title: 'Réservation refusée',
            body: `Votre réservation ${reservation}${shopSuffixFr(data.shopName)} a été refusée par le commerçant.`,
          };

    case 'reservation-cancelled-customer':
      return isAr
        ? { title: 'تم إلغاء الحجز', body: `تم إلغاء حجزك ${reservation}${shopSuffixAr(data.shopName)}.` }
        : { title: 'Réservation annulée', body: `Votre réservation ${reservation}${shopSuffixFr(data.shopName)} a été annulée.` };

    case 'reservation-cancelled-merchant':
      return isAr
        ? { title: 'ألغى العميل الحجز', body: `ألغى العميل الحجز ${reservation} على العرض ${offer}.` }
        : { title: 'Réservation annulée par le client', body: `Le client a annulé la réservation ${reservation} sur l'offre ${offer}.` };

    case 'reservation-picked-up':
      return isAr
        ? { title: 'تم استلام الطلب', body: `تم استلام حجزك ${reservation} بنجاح.` }
        : { title: 'Réservation récupérée', body: `Votre réservation ${reservation} a bien été récupérée.` };

    case 'reservation-expired':
      return isAr
        ? { title: 'انتهت صلاحية الحجز', body: `انتهت صلاحية حجزك ${reservation} دون استلامه.` }
        : { title: 'Réservation expirée', body: `Votre réservation ${reservation} a expiré sans être récupérée.` };

    case 'merchant-approved':
      return isAr
        ? { title: 'تمت الموافقة على المتجر', body: `تمت الموافقة على متجرك${shopSuffixAr(data.shopName)}.` }
        : { title: 'Boutique approuvée', body: `Votre boutique${shopSuffixFr(data.shopName)} a été approuvée.` };

    case 'merchant-rejected':
      return isAr
        ? {
            title: 'تم رفض طلب التاجر',
            body: `تم رفض طلب متجرك${shopSuffixAr(data.shopName)}.${data.reason ? ` السبب: ${data.reason}.` : ''}`,
          }
        : {
            title: 'Dossier commerçant refusé',
            body: `Votre dossier${shopSuffixFr(data.shopName)} a été refusé.${data.reason ? ` Motif : ${data.reason}.` : ''}`,
          };

    case 'merchant-suspended':
      return isAr
        ? {
            title: 'تم تعليق المتجر',
            body: `تم تعليق متجرك${shopSuffixAr(data.shopName)}.${data.reason ? ` السبب: ${data.reason}.` : ''}`,
          }
        : {
            title: 'Boutique suspendue',
            body: `Votre boutique${shopSuffixFr(data.shopName)} a été suspendue.${data.reason ? ` Motif : ${data.reason}.` : ''}`,
          };

    case 'merchant-reactivated':
      return isAr
        ? { title: 'تمت إعادة تفعيل المتجر', body: `تمت إعادة تفعيل متجرك${shopSuffixAr(data.shopName)}.` }
        : { title: 'Boutique réactivée', body: `Votre boutique${shopSuffixFr(data.shopName)} a été réactivée.` };

    case 'offer-date-verified':
      return isAr
        ? {
            title: 'تم التحقق من العرض',
            body: `تم التحقق من تاريخ صلاحية عرضك ${offer}${data.verifiedDate ? ` (${data.verifiedDate})` : ''}.`,
          }
        : {
            title: 'Offre vérifiée',
            body: `La date de péremption de votre offre ${offer} a été vérifiée${data.verifiedDate ? ` (${data.verifiedDate})` : ''}.`,
          };

    case 'offer-manual-review':
      return isAr
        ? { title: 'العرض قيد المراجعة', body: `عرضك ${offer} قيد المراجعة اليدوية من طرف فريقنا.` }
        : { title: "Offre en cours d'examen", body: `Votre offre ${offer} est en cours d'examen manuel par notre équipe.` };

    case 'offer-date-rejected':
      return isAr
        ? {
            title: 'تم رفض العرض',
            body: `تم رفض عرضك ${offer}.${data.reason ? ` السبب: ${data.reason}.` : ''}`,
          }
        : {
            title: 'Offre refusée',
            body: `Votre offre ${offer} a été refusée.${data.reason ? ` Motif : ${data.reason}.` : ''}`,
          };
  }
}
