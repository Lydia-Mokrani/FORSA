import type { EventEnvelope } from '@forsa/common';
import {
  handleMerchantEvent,
  handleOfferEvent,
  handleReservationEvent,
  initBusinessEventSubscriptions,
} from '../src/events/business-events.consumer';
import {
  QUEUE_MERCHANTS,
  QUEUE_OFFERS,
  QUEUE_RESERVATIONS,
} from '../src/events/queues';
import { eventBus } from '../src/services/event-bus';
import { prisma } from '../src/config/prisma';

jest.mock('../src/services/event-bus', () => ({
  eventBus: {
    connect: jest.fn().mockResolvedValue(undefined),
    publish: jest.fn().mockResolvedValue(undefined),
    subscribe: jest.fn().mockResolvedValue(undefined),
    isBrokerUp: jest.fn().mockReturnValue(true),
  },
}));

jest.mock('../src/config/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    processedEvent: { create: jest.fn() },
  },
}));

const mockPrisma = prisma as unknown as { $transaction: jest.Mock };

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const MERCHANT_ID = '22222222-2222-4222-8222-222222222222';
const SHOP_ID = '33333333-3333-4333-8333-333333333333';
const RESERVATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OFFER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let tx: {
  processedEvent: { create: jest.Mock };
  shop: { findUnique: jest.Mock };
  contact: { findUnique: jest.Mock };
  notification: { createMany: jest.Mock };
};
let processedKeys: Set<string>;
let warnSpy: jest.SpyInstance;

function makeEvent(type: string, payload: Record<string, unknown>, eventId: string): EventEnvelope {
  return {
    eventId,
    type,
    name: type,
    occurredAt: new Date().toISOString(),
    data: payload,
    payload,
  };
}

function reservationPayload(extra: Record<string, unknown> = {}) {
  return {
    reservationId: RESERVATION_ID,
    customerId: CUSTOMER_ID,
    shopId: SHOP_ID,
    offerId: OFFER_ID,
    quantity: 2,
    ...extra,
  };
}

function createdRows(): any[] {
  expect(tx.notification.createMany).toHaveBeenCalledTimes(1);
  return tx.notification.createMany.mock.calls[0][0].data;
}

describe('MS5 Business Event Consumers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    processedKeys = new Set();
    tx = {
      processedEvent: {
        create: jest.fn(async ({ data }: any) => {
          if (processedKeys.has(data.eventId)) {
            const err: any = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
          processedKeys.add(data.eventId);
          return {};
        }),
      },
      shop: { findUnique: jest.fn().mockResolvedValue(null) },
      contact: { findUnique: jest.fn().mockResolvedValue(null) },
      notification: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    mockPrisma.$transaction.mockImplementation(async (work: any) => work(tx));
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('doit déclarer les files durables avec les routing keys exactes', async () => {
    await initBusinessEventSubscriptions();

    expect(eventBus.subscribe).toHaveBeenCalledWith(
      [
        'reservation.created',
        'reservation.accepted',
        'reservation.refused',
        'reservation.cancelled',
        'reservation.picked_up',
        'reservation.expired',
      ],
      expect.any(Function),
      QUEUE_RESERVATIONS
    );
    expect(eventBus.subscribe).toHaveBeenCalledWith(
      ['merchant.approved', 'merchant.rejected', 'merchant.suspended', 'merchant.reactivated'],
      expect.any(Function),
      QUEUE_MERCHANTS
    );
    expect(eventBus.subscribe).toHaveBeenCalledWith(
      ['offer.date_verified', 'offer.date_verified.rejected', 'offer.manual_review'],
      expect.any(Function),
      QUEUE_OFFERS
    );
  });

  it('reservation.created doit notifier le client et le commerçant (IN_APP + EMAIL)', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId === CUSTOMER_ID
        ? { userId: CUSTOMER_ID, email: 'client@example.test' }
        : { userId: MERCHANT_ID, email: 'merchant@example.test' }
    );

    await handleReservationEvent(
      makeEvent('reservation.created', reservationPayload({ code: 'CODE123' }), 'evt-res-1')
    );

    expect(tx.processedEvent.create).toHaveBeenCalledWith({ data: { eventId: 'evt-res-1' } });

    const rows = createdRows();
    expect(rows).toHaveLength(4);

    const customerEmail = rows.find(
      (row) => row.channel === 'EMAIL' && row.userId === CUSTOMER_ID
    );
    const merchantEmail = rows.find(
      (row) => row.channel === 'EMAIL' && row.userId === MERCHANT_ID
    );
    expect(customerEmail).toMatchObject({
      template: 'reservation-created',
      status: 'QUEUED',
    });
    expect(customerEmail.nextAttemptAt).toBeInstanceOf(Date);
    expect(customerEmail.data.code).toBe('CODE123');
    expect(merchantEmail).toMatchObject({
      template: 'merchant-reservation-created',
      status: 'QUEUED',
    });
    expect(merchantEmail.data.code).toBeUndefined();
    expect(customerEmail.data.to).toBeUndefined();

    expect(rows.filter((row) => row.channel === 'IN_APP')).toHaveLength(2);
    expect(rows.filter((row) => row.channel === 'IN_APP')[0].status).toBe('SENT');
  });

  it('reservation.accepted ne doit notifier que le client', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockResolvedValue({
      userId: CUSTOMER_ID,
      email: 'client@example.test',
    });

    await handleReservationEvent(
      makeEvent('reservation.accepted', reservationPayload(), 'evt-res-accepted')
    );

    const rows = createdRows();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.userId === CUSTOMER_ID)).toBe(true);
    expect(rows.find((row) => row.channel === 'EMAIL').template).toBe('reservation-accepted');
  });

  it('reservation.cancelled doit aussi notifier le commerçant', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId === CUSTOMER_ID
        ? { userId: CUSTOMER_ID, email: 'client@example.test' }
        : { userId: MERCHANT_ID, email: 'merchant@example.test' }
    );

    await handleReservationEvent(
      makeEvent('reservation.cancelled', reservationPayload(), 'evt-res-cancelled')
    );

    const rows = createdRows();
    expect(rows).toHaveLength(4);
    expect(
      rows.find((row) => row.userId === MERCHANT_ID && row.channel === 'EMAIL').template
    ).toBe('merchant-reservation-cancelled');
  });

  it('doit conserver la notification IN_APP sans e-mail si le contact manque (sans PII en log)', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId === MERCHANT_ID
        ? { userId: MERCHANT_ID, email: 'merchant@example.test' }
        : null
    );

    await handleReservationEvent(
      makeEvent('reservation.created', reservationPayload({ code: 'CODE456' }), 'evt-res-missing')
    );

    const rows = createdRows();
    expect(rows).toHaveLength(3);
    expect(
      rows.some((row) => row.userId === CUSTOMER_ID && row.channel === 'EMAIL')
    ).toBe(false);
    expect(
      rows.some((row) => row.userId === CUSTOMER_ID && row.channel === 'IN_APP')
    ).toBe(true);

    const warnings = warnSpy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(warnings).toContain('Contact introuvable');
    expect(warnings).not.toContain('client@example.test');
    expect(warnings).not.toContain('CODE456');
  });

  it('doit conserver IN_APP et ignorer EMAIL si le contact a un email null', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId === CUSTOMER_ID
        ? { userId: CUSTOMER_ID, email: null }
        : { userId: MERCHANT_ID, email: 'merchant@example.test' }
    );

    await handleReservationEvent(
      makeEvent('reservation.created', reservationPayload({ code: 'CODE789' }), 'evt-res-null-email')
    );

    const rows = createdRows();
    expect(rows).toHaveLength(3);
    expect(
      rows.some((row) => row.userId === CUSTOMER_ID && row.channel === 'IN_APP')
    ).toBe(true);
    expect(
      rows.some((row) => row.userId === CUSTOMER_ID && row.channel === 'EMAIL')
    ).toBe(false);
    expect(
      rows.find((row) => row.userId === MERCHANT_ID && row.channel === 'EMAIL').template
    ).toBe('merchant-reservation-created');

    const warnings = warnSpy.mock.calls.map((call) => String(call[0])).join('\n');
    expect(warnings).toContain('sans e-mail');
    expect(warnings).not.toContain('merchant@example.test');
    expect(warnings).not.toContain('CODE789');
  });

  it('doit dédupliquer les décisions commerçant MS1/MS4 par clé métier', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockResolvedValue({
      userId: MERCHANT_ID,
      email: 'merchant@example.test',
    });

    const payload = {
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      merchantId: MERCHANT_ID,
      decidedAt: '2026-12-04T10:00:00.000Z',
    };

    await handleMerchantEvent(makeEvent('merchant.approved', payload, 'evt-ms4-approved'));
    await handleMerchantEvent(makeEvent('merchant.approved', payload, 'evt-ms1-approved'));

    expect(processedKeys.has(`business:merchant.approved:${SHOP_ID}:${payload.decidedAt}`)).toBe(
      true
    );
    expect(tx.notification.createMany).toHaveBeenCalledTimes(1);
    const rows = tx.notification.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ userId: MERCHANT_ID, type: 'merchant.approved' });
    expect(rows.find((row: any) => row.channel === 'EMAIL').template).toBe('merchant-approved');
  });

  it('offer.date_verified doit notifier le propriétaire via shops', async () => {
    tx.shop.findUnique.mockResolvedValue({
      shopId: SHOP_ID,
      userId: MERCHANT_ID,
      name: 'Boulangerie Test',
    });
    tx.contact.findUnique.mockResolvedValue({
      userId: MERCHANT_ID,
      email: 'merchant@example.test',
    });

    await handleOfferEvent(
      makeEvent(
        'offer.date_verified',
        { offerId: OFFER_ID, shopId: SHOP_ID, verifiedDate: '2026-12-31' },
        'evt-offer-verified'
      )
    );

    const rows = createdRows();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.userId === MERCHANT_ID)).toBe(true);
    expect(rows.find((row) => row.channel === 'EMAIL').template).toBe('offer-date-verified');
  });

  it('doit ignorer une offre sans boutique tout en marquant l’événement traité', async () => {
    tx.shop.findUnique.mockResolvedValue(null);

    await handleOfferEvent(
      makeEvent('offer.manual_review', { offerId: OFFER_ID }, 'evt-offer-no-shop')
    );

    expect(tx.notification.createMany).not.toHaveBeenCalled();
    expect(processedKeys.has('evt-offer-no-shop')).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Boutique introuvable'));
  });
});
