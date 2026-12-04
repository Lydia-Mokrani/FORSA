import type { EventEnvelope } from '@forsa/common';
import {
  handleShopCreated,
  handleUserRegistered,
  initIngestSubscriptions,
} from '../src/events/ingest.consumer';
import { QUEUE_SHOP_CREATED, QUEUE_USER_REGISTERED } from '../src/events/queues';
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

const mockPrisma = prisma as unknown as {
  $transaction: jest.Mock;
};

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SHOP_ID = '33333333-3333-4333-8333-333333333333';

let tx: {
  processedEvent: { create: jest.Mock };
  contact: { upsert: jest.Mock };
  shop: { upsert: jest.Mock };
};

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

describe('MS5 Ingest Consumers (contacts & shops)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    tx = {
      processedEvent: { create: jest.fn().mockResolvedValue({}) },
      contact: { upsert: jest.fn().mockResolvedValue({}) },
      shop: { upsert: jest.fn().mockResolvedValue({}) },
    };
    mockPrisma.$transaction.mockImplementation(async (work: any) => work(tx));
  });

  it('doit déclarer les files durables avec les routing keys exactes', async () => {
    await initIngestSubscriptions();

    expect(eventBus.subscribe).toHaveBeenCalledWith(
      'user.registered',
      expect.any(Function),
      QUEUE_USER_REGISTERED
    );
    expect(eventBus.subscribe).toHaveBeenCalledWith(
      'shop.created',
      expect.any(Function),
      QUEUE_SHOP_CREATED
    );
  });

  it('doit upsert un contact depuis user.registered', async () => {
    await handleUserRegistered(
      makeEvent(
        'user.registered',
        { userId: USER_ID, email: 'client@example.test', role: 'CUSTOMER', fullName: 'Karim' },
        'evt-user-1'
      )
    );

    expect(tx.processedEvent.create).toHaveBeenCalledWith({ data: { eventId: 'evt-user-1' } });
    expect(tx.contact.upsert).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      create: {
        userId: USER_ID,
        email: 'client@example.test',
        fullName: 'Karim',
        role: 'CUSTOMER',
      },
      update: { email: 'client@example.test', role: 'CUSTOMER', fullName: 'Karim' },
    });
  });

  it('doit accepter un contact avec email et fullName null', async () => {
    await handleUserRegistered(
      makeEvent(
        'user.registered',
        { userId: USER_ID, email: null, role: 'CUSTOMER', fullName: null },
        'evt-user-null'
      )
    );

    expect(tx.contact.upsert).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      create: {
        userId: USER_ID,
        email: null,
        fullName: null,
        role: 'CUSTOMER',
      },
      update: { email: null, role: 'CUSTOMER', fullName: null },
    });
  });

  it('ne doit rien réécrire si user.registered est déjà traité', async () => {
    const unique: any = new Error('Unique constraint failed');
    unique.code = 'P2002';
    tx.processedEvent.create.mockRejectedValueOnce(unique);

    await handleUserRegistered(
      makeEvent(
        'user.registered',
        { userId: USER_ID, email: 'client@example.test', role: 'CUSTOMER' },
        'evt-user-dup'
      )
    );

    expect(tx.contact.upsert).not.toHaveBeenCalled();
  });

  it('doit upsert une boutique depuis shop.created avec merchantId en repli', async () => {
    await handleShopCreated(
      makeEvent(
        'shop.created',
        { shopId: SHOP_ID, merchantId: USER_ID, name: 'Boulangerie Test' },
        'evt-shop-1'
      )
    );

    expect(tx.shop.upsert).toHaveBeenCalledWith({
      where: { shopId: SHOP_ID },
      create: { shopId: SHOP_ID, userId: USER_ID, name: 'Boulangerie Test' },
      update: { userId: USER_ID, name: 'Boulangerie Test' },
    });
  });

  it('doit rejeter un payload shop.created sans propriétaire', async () => {
    await expect(
      handleShopCreated(
        makeEvent('shop.created', { shopId: SHOP_ID, name: 'Sans owner' }, 'evt-shop-invalid')
      )
    ).rejects.toThrow('Payload invalide pour shop.created');

    expect(tx.shop.upsert).not.toHaveBeenCalled();
  });
});
