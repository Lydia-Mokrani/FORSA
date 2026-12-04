import {
  createEmailWorker,
  EmailWorkerSettings,
} from '../src/email-sender/email.worker';

interface Row {
  id: string;
  userId: string;
  channel: string;
  status: string;
  template: string | null;
  attempts: number;
  data: any;
  nextAttemptAt: Date | null;
  sentAt: Date | null;
  lastError: string | null;
}

const SETTINGS: EmailWorkerSettings = {
  maxAttempts: 5,
  retryBaseMs: 1000,
  leaseMs: 5000,
  pollMs: 1000,
  batchSize: 10,
  defaultLocale: 'fr',
};

const NOW = new Date('2026-12-04T10:00:00.000Z');

function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    id: 'notification-1',
    userId: '11111111-1111-4111-8111-111111111111',
    channel: 'EMAIL',
    status: 'QUEUED',
    template: 'reservation-accepted',
    attempts: 0,
    data: { reservationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', locale: 'fr' },
    nextAttemptAt: new Date(NOW.getTime() - 60_000),
    sentAt: null,
    lastError: null,
    ...overrides,
  };
}

function createFakeDb(rows: Row[], contact: { email: string | null } | null) {
  return {
    notification: {
      findMany: jest.fn(async ({ where, take }: any) => {
        const cutoff = where.OR?.[1]?.nextAttemptAt?.lte as Date | undefined;
        return rows
          .filter(
            (row) =>
              row.status === 'QUEUED' &&
              row.channel === 'EMAIL' &&
              (!cutoff || !row.nextAttemptAt || row.nextAttemptAt <= cutoff)
          )
          .slice(0, take)
          .map((row) => ({ ...row }));
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const row = rows.find((candidate) => candidate.id === where.id);
        if (!row) {
          return { count: 0 };
        }
        if (where.channel && row.channel !== where.channel) {
          return { count: 0 };
        }
        if (where.status && row.status !== where.status) {
          return { count: 0 };
        }
        const cutoff = where.OR?.[1]?.nextAttemptAt?.lte as Date | undefined;
        if (cutoff && row.nextAttemptAt && row.nextAttemptAt > cutoff) {
          return { count: 0 };
        }
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
    contact: {
      findUnique: jest.fn(async () => contact),
    },
  };
}

function makeSender(result: boolean, delayMs = 0) {
  return {
    send: jest.fn(async () => {
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      return result;
    }),
  };
}

describe('MS5 Email Retry Worker', () => {
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('doit envoyer une ligne échue et la passer en SENT', async () => {
    const row = makeRow();
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(true);
    const worker = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    const count = await worker.processPendingEmails(NOW);

    expect(count).toBe(1);
    expect(sender.send).toHaveBeenCalledWith({
      to: 'user@example.test',
      template: 'reservation-accepted',
      locale: 'fr',
      data: { reservationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    });
    expect(row.status).toBe('SENT');
    expect(row.sentAt).toEqual(NOW);
    expect(row.nextAttemptAt).toBeNull();
  });

  it('doit replanifier un échec avec un backoff et incrémenter attempts', async () => {
    const row = makeRow();
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(false);
    const worker = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    await worker.processPendingEmails(NOW);

    expect(row.status).toBe('QUEUED');
    expect(row.attempts).toBe(1);
    expect(row.lastError).toBe('EMAIL_SEND_FAILED');
    expect(row.nextAttemptAt).toEqual(new Date(NOW.getTime() + 1000));
  });

  it('doit plafonner le backoff à une heure', async () => {
    const row = makeRow({ attempts: 12 });
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(false);
    const worker = createEmailWorker({
      db: db as any,
      sender,
      settings: { ...SETTINGS, maxAttempts: 20, retryBaseMs: 1000 },
    });

    await worker.processPendingEmails(NOW);

    expect(row.status).toBe('QUEUED');
    expect(row.attempts).toBe(13);
    expect(row.nextAttemptAt).toEqual(new Date(NOW.getTime() + 60 * 60 * 1000));
  });

  it('doit passer en FAILED quand le maximum de tentatives est atteint', async () => {
    const row = makeRow({ attempts: 2 });
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(false);
    const worker = createEmailWorker({
      db: db as any,
      sender,
      settings: { ...SETTINGS, maxAttempts: 3 },
    });

    await worker.processPendingEmails(NOW);

    expect(row.status).toBe('FAILED');
    expect(row.attempts).toBe(3);
    expect(row.nextAttemptAt).toBeNull();
  });

  it('doit abandonner une ligne sans contact sans appeler le sender', async () => {
    const row = makeRow();
    const db = createFakeDb([row], null);
    const sender = makeSender(true);
    const worker = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    await worker.processPendingEmails(NOW);

    expect(sender.send).not.toHaveBeenCalled();
    expect(row.status).toBe('FAILED');
    expect(row.lastError).toBe('CONTACT_NOT_FOUND');
    const warnings = warnSpy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(warnings).toContain('Contact introuvable');
    expect(warnings).not.toContain('@example.test');
  });

  it('doit échouer définitivement une ligne dont le contact a un email null', async () => {
    const row = makeRow();
    const db = createFakeDb([row], { email: null });
    const sender = makeSender(true);
    const worker = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    await worker.processPendingEmails(NOW);

    expect(sender.send).not.toHaveBeenCalled();
    expect(row.status).toBe('FAILED');
    expect(row.lastError).toBe('CONTACT_EMAIL_MISSING');
    expect(row.nextAttemptAt).toBeNull();
    const warnings = warnSpy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(warnings).toContain('Contact sans e-mail');
    expect(warnings).not.toContain('@example.test');
  });

  it('doit empêcher deux ticks du même worker de se chevaucher', async () => {
    const row = makeRow();
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(true, 10);
    const worker = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    const counts = await Promise.all([
      worker.processPendingEmails(NOW),
      worker.processPendingEmails(NOW),
    ]);

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(counts.sort()).toEqual([0, 1]);
  });

  it('doit empêcher deux workers concurrents d’envoyer la même ligne deux fois', async () => {
    const row = makeRow();
    const db = createFakeDb([row], { email: 'user@example.test' });
    const sender = makeSender(true, 10);
    const first = createEmailWorker({ db: db as any, sender, settings: SETTINGS });
    const second = createEmailWorker({ db: db as any, sender, settings: SETTINGS });

    const counts = await Promise.all([
      first.processPendingEmails(NOW),
      second.processPendingEmails(NOW),
    ]);

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(counts[0] + counts[1]).toBe(1);
    expect(row.status).toBe('SENT');
  });
});
