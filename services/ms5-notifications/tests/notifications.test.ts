import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { prisma } from '../src/config/prisma';
import { app } from '../src/index';

jest.mock('../src/config/prisma', () => ({
  prisma: {
    notification: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  },
}));

jest.mock('../src/services/event-bus', () => ({
  eventBus: {
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    publish: jest.fn().mockResolvedValue(undefined),
    subscribe: jest.fn().mockResolvedValue(undefined),
    isBrokerUp: jest.fn().mockReturnValue(true),
  },
}));

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
}) as { publicKey: string; privateKey: string };

process.env.JWT_PUBLIC_KEY = publicKey;
process.env.JWT_PUBLIC_KEY_PATH = '';

const mockPrisma = prisma as unknown as {
  notification: {
    findMany: jest.Mock;
    count: jest.Mock;
    findFirst: jest.Mock;
    updateMany: jest.Mock;
  };
};

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const NOTIF_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const tokenFor = (sub: string): string =>
  jwt.sign({ sub }, privateKey, { algorithm: 'RS256', expiresIn: '1h' });

const authA = `Bearer ${tokenFor(USER_A)}`;
const authB = `Bearer ${tokenFor(USER_B)}`;

function makeNotification(id: string, title: string) {
  return {
    id,
    type: 'OFFER',
    title,
    body: `${title} body`,
    data: null,
    channel: 'IN_APP',
    status: 'SENT',
    attempts: 1,
    lastError: null,
    readAt: null,
    createdAt: new Date('2026-12-04T10:00:00.000Z'),
    sentAt: new Date('2026-12-04T10:00:01.000Z'),
  };
}

describe('MS5 Notifications API', () => {
  beforeEach(() => {
    mockPrisma.notification.findMany.mockResolvedValue([]);
    mockPrisma.notification.count.mockResolvedValue(0);
    mockPrisma.notification.findFirst.mockResolvedValue(null);
    mockPrisma.notification.updateMany.mockResolvedValue({ count: 0 });
  });

  describe('Authentification (HTTP 401)', () => {
    it.each([
      ['get', '/api/notifications'],
      ['patch', `/api/notifications/${NOTIF_ID}/read`],
      ['post', '/api/notifications/read-all'],
    ])('doit refuser %s %s sans token', async (method, path) => {
      const response = await (request(app) as any)[method](path);

      expect(response.status).toBe(401);
      expect(response.body.error).toEqual({
        code: 'UNAUTHORIZED',
        message: expect.any(String),
        details: [],
      });
    });

    it('doit refuser un token malformé', async () => {
      const response = await request(app)
        .get('/api/notifications')
        .set('Authorization', 'Bearer fake.invalid.jwt.token');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('Isolation des utilisateurs', () => {
    it('ne doit exposer que les notifications du propriétaire du token', async () => {
      const itemA = makeNotification('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Pour A');
      const itemB = makeNotification('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Pour B');

      mockPrisma.notification.findMany.mockImplementation(async (args: any) =>
        args.where.userId === USER_A ? [itemA] : [itemB]
      );
      mockPrisma.notification.count.mockResolvedValue(1);

      const responseA = await request(app)
        .get('/api/notifications')
        .set('Authorization', authA);

      expect(responseA.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_A, channel: 'IN_APP' },
        })
      );
      expect(mockPrisma.notification.count).toHaveBeenCalledWith({
        where: { userId: USER_A, channel: 'IN_APP' },
      });
      expect(mockPrisma.notification.count).toHaveBeenCalledWith({
        where: { userId: USER_A, channel: 'IN_APP', readAt: null },
      });
      expect(responseA.body.items.map((item: any) => item.id)).toEqual([itemA.id]);
      expect(responseA.body.unreadCount).toBe(1);

      const responseB = await request(app)
        .get('/api/notifications')
        .set('Authorization', authB);

      expect(responseB.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { userId: USER_B, channel: 'IN_APP' },
        })
      );
      expect(mockPrisma.notification.count).toHaveBeenLastCalledWith({
        where: { userId: USER_B, channel: 'IN_APP', readAt: null },
      });
      expect(responseB.body.items.map((item: any) => item.id)).toEqual([itemB.id]);
      expect(responseB.body.items.some((item: any) => item.id === itemA.id)).toBe(false);
    });
  });

  describe('Filtres in-app et non lues', () => {
    it('ne retourne que les notifications IN_APP par défaut', async () => {
      const response = await request(app)
        .get('/api/notifications')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER_A, channel: 'IN_APP' } })
      );
      expect(mockPrisma.notification.count).toHaveBeenNthCalledWith(1, {
        where: { userId: USER_A, channel: 'IN_APP' },
      });
    });

    it('filtre readAt=null quand unread=true', async () => {
      mockPrisma.notification.findMany.mockResolvedValue([
        makeNotification(NOTIF_ID, 'Non lue'),
      ]);
      mockPrisma.notification.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1);

      const response = await request(app)
        .get('/api/notifications?unread=true')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_A, channel: 'IN_APP', readAt: null },
        })
      );
      expect(mockPrisma.notification.count).toHaveBeenNthCalledWith(1, {
        where: { userId: USER_A, channel: 'IN_APP', readAt: null },
      });
      expect(response.body).toMatchObject({ total: 1, unreadCount: 1 });
    });

    it('unreadCount compte toutes les IN_APP non lues indépendamment de la page', async () => {
      mockPrisma.notification.count
        .mockResolvedValueOnce(42)
        .mockResolvedValueOnce(7);

      const response = await request(app)
        .get('/api/notifications?page=2&limit=5')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.count).toHaveBeenNthCalledWith(1, {
        where: { userId: USER_A, channel: 'IN_APP' },
      });
      expect(mockPrisma.notification.count).toHaveBeenNthCalledWith(2, {
        where: { userId: USER_A, channel: 'IN_APP', readAt: null },
      });
      expect(response.body).toMatchObject({ page: 2, total: 42, unreadCount: 7 });
    });
  });

  describe('Pagination', () => {
    it('doit appliquer page=1 et limit=20 par défaut', async () => {
      const response = await request(app)
        .get('/api/notifications')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 20 })
      );
      expect(response.body).toMatchObject({ items: [], page: 1, limit: 20, total: 0 });
    });

    it('doit calculer skip/take et renvoyer les métadonnées de page', async () => {
      mockPrisma.notification.count.mockResolvedValue(42);

      const response = await request(app)
        .get('/api/notifications?page=2&limit=5')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 5, take: 5 })
      );
      expect(response.body).toMatchObject({ page: 2, limit: 5, total: 42 });
    });

    it('doit plafonner limit à 100', async () => {
      const response = await request(app)
        .get('/api/notifications?page=1&limit=500')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 100 })
      );
      expect(response.body.limit).toBe(100);
    });

    it.each([
      '/api/notifications?page=0',
      '/api/notifications?page=abc',
      '/api/notifications?limit=0',
      '/api/notifications?limit=abc',
      '/api/notifications?unread=maybe',
    ])('doit renvoyer 400 pour des paramètres invalides (%s)', async (url) => {
      const response = await request(app)
        .get(url)
        .set('Authorization', authA);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('BAD_REQUEST');
      expect(Array.isArray(response.body.error.details)).toBe(true);
      expect(mockPrisma.notification.findMany).not.toHaveBeenCalled();
    });
  });

  describe('Marquer comme lu', () => {
    it('doit marquer une notification possédée comme lue', async () => {
      mockPrisma.notification.findFirst.mockResolvedValue(makeNotification(NOTIF_ID, 'Titre'));
      mockPrisma.notification.updateMany.mockResolvedValue({ count: 1 });

      const response = await request(app)
        .patch(`/api/notifications/${NOTIF_ID}/read`)
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.findFirst).toHaveBeenCalledWith({
        where: { id: NOTIF_ID, userId: USER_A },
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          data: true,
          channel: true,
          status: true,
          attempts: true,
          lastError: true,
          readAt: true,
          createdAt: true,
          sentAt: true,
        },
      });
      expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith({
        where: { id: NOTIF_ID, userId: USER_A },
        data: { readAt: expect.any(Date) },
      });
      expect(response.body.notification).toMatchObject({ id: NOTIF_ID, title: 'Titre' });
      expect(response.body.notification.readAt).toEqual(expect.any(String));
    });

    it('doit renvoyer 404 si la notification appartient à un autre utilisateur', async () => {
      mockPrisma.notification.findFirst.mockResolvedValue(null);

      const response = await request(app)
        .patch(`/api/notifications/${NOTIF_ID}/read`)
        .set('Authorization', authA);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
      expect(mockPrisma.notification.updateMany).not.toHaveBeenCalled();
    });

    it('doit marquer toutes les notifications non lues de l’utilisateur', async () => {
      mockPrisma.notification.updateMany.mockResolvedValue({ count: 3 });

      const response = await request(app)
        .post('/api/notifications/read-all')
        .set('Authorization', authA);

      expect(response.status).toBe(200);
      expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_A, readAt: null },
        data: { readAt: expect.any(Date) },
      });
      expect(response.body).toEqual({ updated: 3 });
    });
  });
});
