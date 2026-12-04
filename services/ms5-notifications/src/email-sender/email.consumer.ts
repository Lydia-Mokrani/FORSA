import { eventBus } from '../services/event-bus';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { IEmailSender, EmailTemplate } from './email.interface';
import { SmtpEmailSender } from './smtp.sender';
import { LogMaskedEmailSender } from './log-masked.sender';
import { maskEmail } from '@forsa/common';
import { resolveEventKey } from '../events/event-key';
import { claimProcessedEvent } from '../events/idempotency';

export function createEmailSender(): IEmailSender {
  if (config.emailDriver === 'smtp') {
    return new SmtpEmailSender();
  }
  return new LogMaskedEmailSender();
}

export const emailSender: IEmailSender = createEmailSender();

export interface EmailSendPayload {
  eventId?: string;
  to: string;
  template: EmailTemplate;
  locale?: string;
  code?: string;
  delayHours?: number;
  data?: {
    code?: string;
    delayHours?: number;
    [key: string]: any;
  };
}

const VALID_TEMPLATES: EmailTemplate[] = [
  'verify',
  'recovery',
  'phone-changed',
  'phone-change-pending',
];

/**
 * Initialise l'écoute de l'événement email.send émis par MS1.
 * Idempotence persistante : processed_events n'est écrit qu'après un envoi réussi.
 */
export async function initEmailSubscriptions(): Promise<void> {
  await eventBus.subscribe(
    'email.send',
    async (event) => {
      const payload = (event.payload || event.data) as EmailSendPayload;
      if (!payload || !payload.to) {
        console.warn('[EmailConsumer] ⚠️ Message email.send invalide (destinataire manquant) ignoré.');
        return;
      }

      // Règle métier : tout template inconnu est routé vers la Dead-Letter Queue (DLQ)
      if (!VALID_TEMPLATES.includes(payload.template)) {
        throw new Error(`Unknown email template: "${payload.template}". Message routé vers Dead-Letter Queue.`);
      }

      const eventId = resolveEventKey(event);
      const alreadyProcessed = await prisma.processedEvent.findUnique({ where: { eventId } });
      if (alreadyProcessed) {
        console.log(`[EmailConsumer] ℹ️ Événement dupliqué ignoré (eventId=${eventId}).`);
        return;
      }

      const code = payload.code ?? payload.data?.code;
      const delayHours = payload.delayHours ?? payload.data?.delayHours;

      // Vérification d'expiration : message expiration = code TTL
      if (event.occurredAt && code) {
        const occurredMs = new Date(event.occurredAt).getTime();
        const ttlSeconds =
          payload.template === 'recovery'
            ? config.emailRecoveryTtlSeconds
            : config.emailVerifyTtlSeconds;

        if (!isNaN(occurredMs) && Date.now() > occurredMs + ttlSeconds * 1000) {
          console.warn(
            `[EmailConsumer] ⏰ Code e-mail expiré (émis il y a > ${ttlSeconds}s) pour ${maskEmail(
              payload.to
            )}. Message abandonné.`
          );
          await claimProcessedEvent(eventId);
          return;
        }
      }

      let sent = false;
      try {
        sent = await emailSender.send({
          to: payload.to,
          template: payload.template,
          code,
          delayHours,
          data: payload.data,
          locale: payload.locale,
        });
      } catch (err: any) {
        console.error(
          `[EmailConsumer] Erreur lors de l'envoi de l'e-mail à ${maskEmail(payload.to)}:`,
          err?.message || err
        );
        throw err;
      }

      if (!sent) {
        console.error(`[EmailConsumer] Envoi refusé par le transport pour ${maskEmail(payload.to)}.`);
        throw new Error('EMAIL_SEND_FAILED');
      }

      await claimProcessedEvent(eventId);
    },
    'q.ms5-notifications.email.send'
  );

  console.log('[EmailConsumer] 📧 Consommateur email.send initialisé sur q.ms5-notifications.email.send.');
}
