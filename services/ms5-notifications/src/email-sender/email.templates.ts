import { EmailTemplate } from './email.interface';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function buildEmail(
  subject: string,
  text: string,
  isAr: boolean,
  heading: string,
  bodyHtml: string
): RenderedEmail {
  const direction = isAr ? ' direction: rtl; text-align: right;' : '';
  return {
    subject,
    text,
    html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;${direction}"><h2 style="color: #0d9488;">${heading}</h2>${bodyHtml}</div>`,
  };
}

function highlight(value: string): string {
  return `<div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; text-align: center; font-size: 20px; font-weight: bold; letter-spacing: 2px; color: #111827; margin: 20px 0;">${value}</div>`;
}

export function renderEmail(
  template: EmailTemplate,
  data: { code?: string; delayHours?: number; [key: string]: any } = {},
  locale: string = 'fr'
): RenderedEmail {
  const isAr = locale.startsWith('ar');

  switch (template) {
    case 'verify': {
      const code = data.code || '';
      if (isAr) {
        return {
          subject: 'فرصة (FORSA) — تأكيد بريدك الإلكتروني',
          text: `مرحبا بك،\n\nرمز تأكيد بريدك الإلكتروني هو: ${code}\nهذا الرمز صالح لمدة 10 دقائق.\nلا تشارك هذا الرمز مع أي شخص.`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">
              <h2 style="color: #0d9488;">FORSA — تأكيد بريدك الإلكتروني</h2>
              <p>مرحباً بك في منصة FORSA،</p>
              <p>رمز التأكيد الخاص بك هو:</p>
              <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #111827; margin: 20px 0;">
                ${code}
              </div>
              <p style="color: #6b7280; font-size: 14px;">⏱️ هذا الرمز صالح لمدة 10 دقائق. لا تشارك هذا الرمز مع أي شخص.</p>
            </div>
          `,
        };
      }
      return {
        subject: 'FORSA — Vérification de votre adresse e-mail',
        text: `Bonjour,\n\nVotre code de vérification FORSA est : ${code}\n\nCe code est valable 10 minutes.\nNe partagez jamais ce code.`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #0d9488;">FORSA — Vérification de votre compte</h2>
            <p>Bonjour,</p>
            <p>Voici votre code de vérification pour confirmer votre adresse e-mail sur FORSA :</p>
            <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #111827; margin: 20px 0;">
              ${code}
            </div>
            <p style="color: #6b7280; font-size: 14px;">⏱️ Ce code est valable pendant 10 minutes. Ne partagez jamais ce code.</p>
          </div>
        `,
      };
    }

    case 'recovery': {
      const code = data.code || '';
      if (isAr) {
        return {
          subject: 'فرصة (FORSA) — استعادة الحساب',
          text: `مرحبا،\n\nتم طلب استعادة حسابك على FORSA.\nرمز الاستعادة هو: ${code}\nهذا الرمز صالح لمدة 15 دقيقة.\nإذا لم تكن أنت صاحب هذا الطلب، يمكنك تجاهل هذه الرسالة بأمان.`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">
              <h2 style="color: #0d9488;">FORSA — استعادة حسابك</h2>
              <p>مرحباً،</p>
              <p>تم طلب رمز لاستعادة حسابك وتعيين رقم هاتف جديد على منصة FORSA:</p>
              <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #111827; margin: 20px 0;">
                ${code}
              </div>
              <p style="color: #6b7280; font-size: 14px;">⏱️ هذا الرمز صالح لمدة 15 دقيقة. إذا لم تكن صاحب هذا الطلب، يمكنك تجاهل هذه الرسالة بأمان.</p>
            </div>
          `,
        };
      }
      return {
        subject: 'FORSA — Récupération de votre compte',
        text: `Bonjour,\n\nUne demande de récupération a été initiée pour votre compte FORSA.\nVotre code de récupération est : ${code}\n\nCe code est valable 15 minutes.\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #0d9488;">FORSA — Récupération de votre compte</h2>
            <p>Bonjour,</p>
            <p>Une demande de récupération de compte a été demandée. Utilisez le code ci-dessous pour poursuivre :</p>
            <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #111827; margin: 20px 0;">
              ${code}
            </div>
            <p style="color: #6b7280; font-size: 14px;">⏱️ Ce code est valable pendant 15 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
          </div>
        `,
      };
    }

    case 'phone-changed': {
      if (isAr) {
        return {
          subject: 'فرصة (FORSA) — تم تغيير رقم الهاتف بنجاح',
          text: `مرحبا،\n\nتم تحديث رقم الهاتف المرتبط بحسابك على FORSA بنجاح.\nإذا لم تكن أنت من قام بهذا الإجراء، يرجى الاتصال بالدعم فوراً.`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">
              <h2 style="color: #0d9488;">FORSA — تم تغيير رقم الهاتف</h2>
              <p>مرحباً،</p>
              <p>تم تحديث رقم الهاتف المرتبط بحسابك بنجاح.</p>
              <p style="color: #ef4444; font-size: 14px;">⚠️ إذا لم تكن أنت صاحب هذا التغيير، يرجى التواصل مع فريق الدعم فوراً لحماية حسابك.</p>
            </div>
          `,
        };
      }
      return {
        subject: 'FORSA — Numéro de téléphone mis à jour',
        text: `Bonjour,\n\nLe numéro de téléphone associé à votre compte FORSA a été mis à jour avec succès.\nSi vous n'êtes pas à l'origine de cette modification, contactez immédiatement le support.`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #0d9488;">FORSA — Numéro de téléphone mis à jour</h2>
            <p>Bonjour,</p>
            <p>Le numéro de téléphone lié à votre compte FORSA a bien été mis à jour.</p>
            <p style="color: #ef4444; font-size: 14px;">⚠️ Si vous n'êtes pas à l'origine de cette modification, contactez immédiatement l'équipe support FORSA.</p>
          </div>
        `,
      };
    }

    case 'phone-change-pending': {
      const delay = data.delayHours || 24;
      if (isAr) {
        return {
          subject: 'فرصة (FORSA) — طلب تغيير رقم هاتف المتجر قيد الانتظار',
          text: `مرحبا،\n\nتم استلام طلب تغيير رقم الهاتف لمتجرك المعتمد على FORSA.\nلدواعي الأمان، سيتم تفعيل الرقم الجديد بعد انقضاء ${delay} ساعة.\nإذا لم تكن أنت من قام بهذا الطلب، تواصل فوراً مع الدعم لإلغائه: support@forsa.dz`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; direction: rtl; text-align: right;">
              <h2 style="color: #0d9488;">FORSA — طلب تغيير رقم هاتف المتجر</h2>
              <p>مرحباً،</p>
              <p>تم استلام طلب تغيير رقم الهاتف لمتجرك المعتمد على FORSA.</p>
              <p>🔒 <strong>إجراء أمني :</strong> سيصبح الرقم الجديد نشطاً بعد انقضاء مهلة أمان مدتها <strong>${delay} ساعة</strong>.</p>
              <p style="color: #ef4444; font-size: 14px;">⚠️ إذا لم تكن أنت من طلب هذا التغيير، يرجى التواصل فوراً مع الدعم لإيقاف هذه العملية وحماية متجرك: support@forsa.dz</p>
            </div>
          `,
        };
      }
      return {
        subject: 'FORSA — Changement de numéro de téléphone en attente (Sécurité boutique)',
        text: `Bonjour,\n\nUne demande de changement de numéro a été validée pour votre boutique approuvée sur FORSA.\nPar mesure de sécurité, le nouveau numéro deviendra actif dans un délai de ${delay} heures.\nSi vous n'êtes pas à l'origine de cette demande, contactez immédiatement le support pour annuler l'opération: support@forsa.dz`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #0d9488;">FORSA — Sécurité Commerçant : Changement de numéro en attente</h2>
            <p>Bonjour,</p>
            <p>Une demande de changement de numéro de téléphone a été enregistrée pour votre boutique vérifiée sur FORSA.</p>
            <p>🔒 <strong>Délai de sécurité :</strong> Pour protéger votre boutique et vos réservations, le nouveau numéro ne sera activé que dans <strong>${delay} heures</strong>.</p>
            <p style="color: #ef4444; font-size: 14px;">⚠️ Si vous n'êtes pas à l'origine de cette demande, contactez immédiatement l'assistance FORSA pour bloquer la modification: support@forsa.dz</p>
          </div>
        `,
      };
    }

    case 'reservation-created': {
      const reservationId = data.reservationId || '';
      const shopName = data.shopName || '';
      const code = escapeHtml(data.code || '');
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم تأكيد الحجز',
          `مرحبا،\n\nتم تأكيد حجزك ${reservationId}${shopName ? ` لدى ${shopName}` : ''}.\nرمز الاستلام: ${data.code || ''}\nاحتفظ بهذا الرمز لاستلام طلبك.`,
          true,
          'FORSA — تم تأكيد الحجز',
          `<p>مرحباً،</p><p>تم تأكيد حجزك ${escapeHtml(reservationId)}${shopName ? ` لدى <strong>${escapeHtml(shopName)}</strong>` : ''}.</p>${highlight(code)}<p style="color: #6b7280; font-size: 14px;">احتفظ برمز الاستلام هذا عند الحضور لاستلام طلبك.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation confirmée',
        `Bonjour,\n\nVotre réservation ${reservationId}${shopName ? ` auprès de ${shopName}` : ''} est confirmée.\nCode de retrait : ${data.code || ''}\n\nPrésentez ce code lors de la récupération.`,
        false,
        'FORSA — Réservation confirmée',
        `<p>Bonjour,</p><p>Votre réservation ${escapeHtml(reservationId)}${shopName ? ` auprès de <strong>${escapeHtml(shopName)}</strong>` : ''} est confirmée.</p>${highlight(code)}<p style="color: #6b7280; font-size: 14px;">Présentez ce code de retrait lors de la récupération de votre commande.</p>`
      );
    }

    case 'reservation-accepted': {
      const reservationId = escapeHtml(data.reservationId || '');
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم قبول الحجز',
          `مرحبا،\n\nتم قبول حجزك ${data.reservationId || ''}${data.shopName ? ` لدى ${data.shopName}` : ''} من طرف التاجر.`,
          true,
          'FORSA — تم قبول الحجز',
          `<p>مرحباً،</p><p>تم قبول حجزك ${reservationId}${shopName ? ` لدى <strong>${shopName}</strong>` : ''} من طرف التاجر.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation acceptée',
        `Bonjour,\n\nVotre réservation ${data.reservationId || ''}${data.shopName ? ` auprès de ${data.shopName}` : ''} a été acceptée par le commerçant.`,
        false,
        'FORSA — Réservation acceptée',
        `<p>Bonjour,</p><p>Votre réservation ${reservationId}${shopName ? ` auprès de <strong>${shopName}</strong>` : ''} a été acceptée par le commerçant.</p>`
      );
    }

    case 'reservation-refused': {
      const reservationId = escapeHtml(data.reservationId || '');
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم رفض الحجز',
          `مرحبا،\n\nنأسف، تم رفض حجزك ${data.reservationId || ''}${data.shopName ? ` لدى ${data.shopName}` : ''}.`,
          true,
          'FORSA — تم رفض الحجز',
          `<p>مرحباً،</p><p>نأسف، تم رفض حجزك ${reservationId}${shopName ? ` لدى <strong>${shopName}</strong>` : ''}.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation refusée',
        `Bonjour,\n\nVotre réservation ${data.reservationId || ''}${data.shopName ? ` auprès de ${data.shopName}` : ''} a été refusée par le commerçant.`,
        false,
        'FORSA — Réservation refusée',
        `<p>Bonjour,</p><p>Votre réservation ${reservationId}${shopName ? ` auprès de <strong>${shopName}</strong>` : ''} a été refusée par le commerçant.</p>`
      );
    }

    case 'reservation-cancelled': {
      const reservationId = escapeHtml(data.reservationId || '');
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم إلغاء الحجز',
          `مرحبا،\n\nتم إلغاء حجزك ${data.reservationId || ''}${data.shopName ? ` لدى ${data.shopName}` : ''}.`,
          true,
          'FORSA — تم إلغاء الحجز',
          `<p>مرحباً،</p><p>تم إلغاء حجزك ${reservationId}${shopName ? ` لدى <strong>${shopName}</strong>` : ''}.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation annulée',
        `Bonjour,\n\nVotre réservation ${data.reservationId || ''}${data.shopName ? ` auprès de ${data.shopName}` : ''} a été annulée.`,
        false,
        'FORSA — Réservation annulée',
        `<p>Bonjour,</p><p>Votre réservation ${reservationId}${shopName ? ` auprès de <strong>${shopName}</strong>` : ''} a été annulée.</p>`
      );
    }

    case 'reservation-picked-up': {
      const reservationId = escapeHtml(data.reservationId || '');
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم استلام الطلب',
          `مرحبا،\n\nتم استلام حجزك ${data.reservationId || ''} بنجاح. شكراً لاستخدامك فرصة.`,
          true,
          'FORSA — تم استلام الطلب',
          `<p>مرحباً،</p><p>تم استلام حجزك ${reservationId} بنجاح. شكراً لاستخدامك فرصة.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation récupérée',
        `Bonjour,\n\nVotre réservation ${data.reservationId || ''} a bien été récupérée. Merci d'utiliser FORSA.`,
        false,
        'FORSA — Réservation récupérée',
        `<p>Bonjour,</p><p>Votre réservation ${reservationId} a bien été récupérée. Merci d'utiliser FORSA.</p>`
      );
    }

    case 'reservation-expired': {
      const reservationId = escapeHtml(data.reservationId || '');
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — انتهت صلاحية الحجز',
          `مرحبا،\n\nانتهت صلاحية حجزك ${data.reservationId || ''} دون استلامه.`,
          true,
          'FORSA — انتهت صلاحية الحجز',
          `<p>مرحباً،</p><p>انتهت صلاحية حجزك ${reservationId} دون استلامه.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation expirée',
        `Bonjour,\n\nVotre réservation ${data.reservationId || ''} a expiré sans être récupérée.`,
        false,
        'FORSA — Réservation expirée',
        `<p>Bonjour,</p><p>Votre réservation ${reservationId} a expiré sans être récupérée.</p>`
      );
    }

    case 'merchant-reservation-created': {
      const reservationId = escapeHtml(data.reservationId || '');
      const offerId = escapeHtml(data.offerId || '');
      const quantity = data.quantity != null ? escapeHtml(data.quantity) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — حجز جديد',
          `مرحبا،\n\nتلقيت حجزاً جديداً (${data.reservationId || ''}) على العرض ${data.offerId || ''}${quantity ? ` بكمية ${data.quantity}` : ''}.`,
          true,
          'FORSA — حجز جديد',
          `<p>مرحباً،</p><p>تلقيت حجزاً جديداً <strong>${reservationId}</strong> على العرض ${offerId}${quantity ? ` بكمية <strong>${quantity}</strong>` : ''}.</p>`
        );
      }
      return buildEmail(
        'FORSA — Nouvelle réservation reçue',
        `Bonjour,\n\nVous avez reçu une nouvelle réservation (${data.reservationId || ''}) sur l'offre ${data.offerId || ''}${quantity ? ` pour une quantité de ${data.quantity}` : ''}.`,
        false,
        'FORSA — Nouvelle réservation reçue',
        `<p>Bonjour,</p><p>Vous avez reçu une nouvelle réservation <strong>${reservationId}</strong> sur l'offre ${offerId}${quantity ? ` pour une quantité de <strong>${quantity}</strong>` : ''}.</p>`
      );
    }

    case 'merchant-reservation-cancelled': {
      const reservationId = escapeHtml(data.reservationId || '');
      const offerId = escapeHtml(data.offerId || '');
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — ألغى العميل الحجز',
          `مرحبا،\n\nقام العميل بإلغاء الحجز ${data.reservationId || ''} على العرض ${data.offerId || ''}.`,
          true,
          'FORSA — ألغى العميل الحجز',
          `<p>مرحباً،</p><p>قام العميل بإلغاء الحجز <strong>${reservationId}</strong> على العرض ${offerId}.</p>`
        );
      }
      return buildEmail(
        'FORSA — Réservation annulée par le client',
        `Bonjour,\n\nLe client a annulé la réservation ${data.reservationId || ''} sur l'offre ${data.offerId || ''}.`,
        false,
        'FORSA — Réservation annulée par le client',
        `<p>Bonjour,</p><p>Le client a annulé la réservation <strong>${reservationId}</strong> sur l'offre ${offerId}.</p>`
      );
    }

    case 'merchant-approved': {
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تمت الموافقة على متجرك',
          `مرحبا،\n\nتمت الموافقة على متجرك${data.shopName ? ` ${data.shopName}` : ''}. يمكنك الآن نشر عروضك.`,
          true,
          'FORSA — تمت الموافقة على متجرك',
          `<p>مرحباً،</p><p>تمت الموافقة على متجرك${shopName ? ` <strong>${shopName}</strong>` : ''}. يمكنك الآن نشر عروضك على فرصة.</p>`
        );
      }
      return buildEmail(
        'FORSA — Boutique approuvée',
        `Bonjour,\n\nVotre boutique${data.shopName ? ` ${data.shopName}` : ''} a été approuvée. Vous pouvez désormais publier vos offres.`,
        false,
        'FORSA — Boutique approuvée',
        `<p>Bonjour,</p><p>Votre boutique${shopName ? ` <strong>${shopName}</strong>` : ''} a été approuvée. Vous pouvez désormais publier vos offres sur FORSA.</p>`
      );
    }

    case 'merchant-rejected': {
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      const reason = data.reason ? escapeHtml(data.reason) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم رفض طلب التاجر',
          `مرحبا،\n\nنأسف، تم رفض طلب متجرك${data.shopName ? ` ${data.shopName}` : ''}.${data.reason ? `\nالسبب: ${data.reason}` : ''}`,
          true,
          'FORSA — تم رفض طلب التاجر',
          `<p>مرحباً،</p><p>نأسف، تم رفض طلب متجرك${shopName ? ` <strong>${shopName}</strong>` : ''}.</p>${reason ? `<p><strong>السبب:</strong> ${reason}</p>` : ''}`
        );
      }
      return buildEmail(
        'FORSA — Dossier commerçant refusé',
        `Bonjour,\n\nNous sommes désolés, votre dossier${data.shopName ? ` pour ${data.shopName}` : ''} a été refusé.${data.reason ? `\nMotif : ${data.reason}` : ''}`,
        false,
        'FORSA — Dossier commerçant refusé',
        `<p>Bonjour,</p><p>Nous sommes désolés, votre dossier${shopName ? ` pour <strong>${shopName}</strong>` : ''} a été refusé.</p>${reason ? `<p><strong>Motif :</strong> ${reason}</p>` : ''}`
      );
    }

    case 'merchant-suspended': {
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      const reason = data.reason ? escapeHtml(data.reason) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم تعليق متجرك',
          `مرحبا،\n\nتم تعليق متجرك${data.shopName ? ` ${data.shopName}` : ''}.${data.reason ? `\nالسبب: ${data.reason}` : ''}`,
          true,
          'FORSA — تم تعليق متجرك',
          `<p>مرحباً،</p><p>تم تعليق متجرك${shopName ? ` <strong>${shopName}</strong>` : ''}.</p>${reason ? `<p><strong>السبب:</strong> ${reason}</p>` : ''}`
        );
      }
      return buildEmail(
        'FORSA — Boutique suspendue',
        `Bonjour,\n\nVotre boutique${data.shopName ? ` ${data.shopName}` : ''} a été suspendue.${data.reason ? `\nMotif : ${data.reason}` : ''}`,
        false,
        'FORSA — Boutique suspendue',
        `<p>Bonjour,</p><p>Votre boutique${shopName ? ` <strong>${shopName}</strong>` : ''} a été suspendue.</p>${reason ? `<p><strong>Motif :</strong> ${reason}</p>` : ''}`
      );
    }

    case 'merchant-reactivated': {
      const shopName = data.shopName ? escapeHtml(data.shopName) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تمت إعادة تفعيل متجرك',
          `مرحبا،\n\nتمت إعادة تفعيل متجرك${data.shopName ? ` ${data.shopName}` : ''}. يمكنك من جديد نشر عروضك.`,
          true,
          'FORSA — تمت إعادة تفعيل متجرك',
          `<p>مرحباً،</p><p>تمت إعادة تفعيل متجرك${shopName ? ` <strong>${shopName}</strong>` : ''}. يمكنك من جديد نشر عروضك.</p>`
        );
      }
      return buildEmail(
        'FORSA — Boutique réactivée',
        `Bonjour,\n\nVotre boutique${data.shopName ? ` ${data.shopName}` : ''} a été réactivée. Vous pouvez de nouveau publier vos offres.`,
        false,
        'FORSA — Boutique réactivée',
        `<p>Bonjour,</p><p>Votre boutique${shopName ? ` <strong>${shopName}</strong>` : ''} a été réactivée. Vous pouvez de nouveau publier vos offres.</p>`
      );
    }

    case 'offer-date-verified': {
      const offerId = escapeHtml(data.offerId || '');
      const verifiedDate = data.verifiedDate ? escapeHtml(data.verifiedDate) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم التحقق من عرضك',
          `مرحبا،\n\nتم التحقق من تاريخ صلاحية عرضك ${data.offerId || ''}${data.verifiedDate ? ` (${data.verifiedDate})` : ''}.`,
          true,
          'FORSA — تم التحقق من عرضك',
          `<p>مرحباً،</p><p>تم التحقق من تاريخ صلاحية عرضك <strong>${offerId}</strong>${verifiedDate ? ` (${verifiedDate})` : ''}.</p>`
        );
      }
      return buildEmail(
        'FORSA — Offre vérifiée',
        `Bonjour,\n\nLa date de péremption de votre offre ${data.offerId || ''} a été vérifiée${data.verifiedDate ? ` (${data.verifiedDate})` : ''}.`,
        false,
        'FORSA — Offre vérifiée',
        `<p>Bonjour,</p><p>La date de péremption de votre offre <strong>${offerId}</strong> a été vérifiée${verifiedDate ? ` (${verifiedDate})` : ''}.</p>`
      );
    }

    case 'offer-manual-review': {
      const offerId = escapeHtml(data.offerId || '');
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — عرضك قيد المراجعة',
          `مرحبا،\n\nعرضك ${data.offerId || ''} قيد المراجعة اليدوية من طرف فريقنا. سيتم إشعارك بالنتيجة.`,
          true,
          'FORSA — عرضك قيد المراجعة',
          `<p>مرحباً،</p><p>عرضك <strong>${offerId}</strong> قيد المراجعة اليدوية من طرف فريقنا. سيتم إشعارك بالنتيجة.</p>`
        );
      }
      return buildEmail(
        'FORSA — Offre en cours d’examen',
        `Bonjour,\n\nVotre offre ${data.offerId || ''} est en cours d'examen manuel par notre équipe. Vous serez informé du résultat.`,
        false,
        'FORSA — Offre en cours d’examen',
        `<p>Bonjour,</p><p>Votre offre <strong>${offerId}</strong> est en cours d'examen manuel par notre équipe. Vous serez informé du résultat.</p>`
      );
    }

    case 'offer-date-rejected': {
      const offerId = escapeHtml(data.offerId || '');
      const reason = data.reason ? escapeHtml(data.reason) : '';
      if (isAr) {
        return buildEmail(
          'فرصة (FORSA) — تم رفض عرضك',
          `مرحبا،\n\nتم رفض عرضك ${data.offerId || ''}.${data.reason ? `\nالسبب: ${data.reason}` : ''}`,
          true,
          'FORSA — تم رفض عرضك',
          `<p>مرحباً،</p><p>تم رفض عرضك <strong>${offerId}</strong>.</p>${reason ? `<p><strong>السبب:</strong> ${reason}</p>` : ''}`
        );
      }
      return buildEmail(
        'FORSA — Offre refusée',
        `Bonjour,\n\nVotre offre ${data.offerId || ''} a été refusée.${data.reason ? `\nMotif : ${data.reason}` : ''}`,
        false,
        'FORSA — Offre refusée',
        `<p>Bonjour,</p><p>Votre offre <strong>${offerId}</strong> a été refusée.</p>${reason ? `<p><strong>Motif :</strong> ${reason}</p>` : ''}`
      );
    }

    default:
      throw new Error(`Unknown email template: ${template}`);
  }
}
