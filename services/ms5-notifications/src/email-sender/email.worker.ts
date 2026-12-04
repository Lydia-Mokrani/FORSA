import { maskEmail } from '@forsa/common';
import { prisma } from '../config/prisma';
import { config } from '../config/env';
import type { EmailTemplate } from '../email-sender/email.interface';
import { emailSender } from '../email-sender/email.consumer';

const MAX_BACKOFF_MS = 60 * 60 * 1000;

interface WorkerNotification {
  id: string;
  userId: string;
  template: string | null;
  attempts: number;
  data: unknown;
}

interface WorkerDb {
  notification: {
    findMany: (args: any) => Promise<WorkerNotification[]>;
    updateMany: (args: any) => Promise<{ count: number }>;
  };
  contact: {
    findUnique: (args: any) => Promise<{ email: string | null } | null>;
  };
}

export interface EmailWorkerSettings {
  maxAttempts: number;
  retryBaseMs: number;
  leaseMs: number;
  pollMs: number;
  batchSize: number;
  defaultLocale: string;
}

export interface EmailWorkerDeps {
  db?: WorkerDb;
  sender?: { send: (options: any) => Promise<boolean> };
  settings?: Partial<EmailWorkerSettings>;
  now?: () => Date;
}

function sanitizeError(err: unknown, email: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'EMAIL_SEND_FAILED');
  return raw.split(email).join('[redacted]').slice(0, 500);
}

export function createEmailWorker(deps: EmailWorkerDeps = {}) {
  const db = deps.db ?? (prisma as unknown as WorkerDb);
  const sender = deps.sender ?? emailSender;
  const settings: EmailWorkerSettings = {
    maxAttempts: config.emailMaxAttempts,
    retryBaseMs: config.emailRetryBaseMs,
    leaseMs: config.emailSendLeaseMs,
    pollMs: config.emailRetryPollMs,
    batchSize: config.emailBatchSize,
    defaultLocale: config.emailDefaultLocale,
    ...deps.settings,
  };
  const clock = deps.now ?? (() => new Date());

  let running = false;
  let timer: NodeJS.Timeout | null = null;

  async function claim(rowId: string, now: Date): Promise<boolean> {
    const result = await db.notification.updateMany({
      where: {
        id: rowId,
        channel: 'EMAIL',
        status: 'QUEUED',
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
      },
      data: { nextAttemptAt: new Date(now.getTime() + settings.leaseMs) },
    });
    return result.count === 1;
  }

  async function markPermanentlyFailed(
    row: WorkerNotification,
    errorCode: string
  ): Promise<void> {
    await db.notification.updateMany({
      where: { id: row.id, channel: 'EMAIL', status: 'QUEUED' },
      data: {
        status: 'FAILED',
        attempts: row.attempts + 1,
        lastError: errorCode,
        nextAttemptAt: null,
      },
    });
  }

  async function markFailedOrRetry(
    row: WorkerNotification,
    now: Date,
    errorCode: string
  ): Promise<void> {
    const attempts = row.attempts + 1;

    if (attempts >= settings.maxAttempts) {
      await db.notification.updateMany({
        where: { id: row.id, channel: 'EMAIL', status: 'QUEUED' },
        data: { status: 'FAILED', attempts, lastError: errorCode, nextAttemptAt: null },
      });
      return;
    }

    const backoff = Math.min(
      settings.retryBaseMs * Math.pow(2, attempts - 1),
      MAX_BACKOFF_MS
    );
    await db.notification.updateMany({
      where: { id: row.id, channel: 'EMAIL', status: 'QUEUED' },
      data: {
        status: 'QUEUED',
        attempts,
        lastError: errorCode,
        nextAttemptAt: new Date(now.getTime() + backoff),
      },
    });
  }

  async function processRow(row: WorkerNotification, now: Date): Promise<boolean> {
    // Verrou atomique : un seul worker peut transformer cette ligne en bail.
    if (!(await claim(row.id, now))) {
      return false;
    }

    const template = row.template as EmailTemplate | null;
    if (!template) {
      await markPermanentlyFailed(row, 'TEMPLATE_MISSING');
      return false;
    }

    const contact = await db.contact.findUnique({
      where: { userId: row.userId },
      select: { email: true },
    });
    if (!contact) {
      // Aucune donnée personnelle dans le log, seulement l'identifiant technique.
      console.warn(
        `[EmailWorker] Contact introuvable (userId=${row.userId}) — e-mail abandonné.`
      );
      await markPermanentlyFailed(row, 'CONTACT_NOT_FOUND');
      return false;
    }

    if (!contact.email) {
      console.warn(
        `[EmailWorker] Contact sans e-mail (userId=${row.userId}) — e-mail abandonné.`
      );
      await markPermanentlyFailed(row, 'CONTACT_EMAIL_MISSING');
      return false;
    }

    const data =
      row.data && typeof row.data === 'object' && !Array.isArray(row.data)
        ? { ...(row.data as Record<string, unknown>) }
        : {};
    const localeValue = data.locale;
    delete data.locale;
    const locale =
      typeof localeValue === 'string' && localeValue.length > 0
        ? localeValue
        : settings.defaultLocale;

    let sent = false;
    let errorCode = 'EMAIL_SEND_FAILED';

    try {
      sent = await sender.send({ to: contact.email, template, locale, data });
    } catch (err) {
      errorCode = sanitizeError(err, contact.email);
      console.error(
        `[EmailWorker] Échec d'envoi pour ${maskEmail(contact.email)}: ${errorCode}`
      );
    }

    if (!sent) {
      if (errorCode === 'EMAIL_SEND_FAILED') {
        console.error(`[EmailWorker] Envoi refusé pour ${maskEmail(contact.email)}.`);
      }
      await markFailedOrRetry(row, now, errorCode);
      return false;
    }

    await db.notification.updateMany({
      where: { id: row.id, channel: 'EMAIL', status: 'QUEUED' },
      data: { status: 'SENT', sentAt: now, lastError: null, nextAttemptAt: null },
    });
    return true;
  }

  async function processPendingEmails(now: Date = clock()): Promise<number> {
    if (running) {
      return 0;
    }
    running = true;

    try {
      const due = await db.notification.findMany({
        where: {
          channel: 'EMAIL',
          status: 'QUEUED',
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
        },
        select: { id: true, userId: true, template: true, attempts: true, data: true },
        orderBy: { createdAt: 'asc' },
        take: settings.batchSize,
      });

      let sentCount = 0;
      for (const row of due) {
        try {
          if (await processRow(row, now)) {
            sentCount++;
          }
        } catch (err: any) {
          console.error('[EmailWorker] Erreur de traitement d’une notification:', err?.message || err);
        }
      }
      return sentCount;
    } finally {
      running = false;
    }
  }

  function start(): void {
    if (timer) {
      return;
    }
    timer = setInterval(() => {
      void processPendingEmails().catch((err: any) => {
        console.error('[EmailWorker] Erreur du cycle de réessai:', err?.message || err);
      });
    }, settings.pollMs);
    timer.unref?.();
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { processPendingEmails, start, stop };
}

export const emailWorker = createEmailWorker();
