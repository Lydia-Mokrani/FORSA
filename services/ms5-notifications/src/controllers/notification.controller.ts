import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { BadRequestError, NotFoundError, UnauthorizedError } from '@forsa/common';
import { prisma } from '../config/prisma';

const MAX_LIMIT = 100;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).default(20),
  unread: z.enum(['true', 'false']).optional(),
});

const idSchema = z.string().uuid('Identifiant de notification invalide.');

const notificationSelect = {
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
} as const;

export class NotificationController {
  /**
   * GET /api/notifications?page=1&limit=20&unread=true
   * Historique paginé des notifications in-app de l'utilisateur connecté.
   */
  public static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.sub;
      if (!userId) {
        throw new UnauthorizedError();
      }

      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new BadRequestError(parsed.error.errors.map((e) => e.message).join(', '));
      }

      const page = parsed.data.page;
      const limit = Math.min(parsed.data.limit, MAX_LIMIT);
      const unreadOnly = parsed.data.unread === 'true';
      const where = unreadOnly
        ? { userId, channel: 'IN_APP' as const, readAt: null }
        : { userId, channel: 'IN_APP' as const };

      const [items, total, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where,
          select: notificationSelect,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.notification.count({ where }),
        prisma.notification.count({
          where: { userId, channel: 'IN_APP', readAt: null },
        }),
      ]);

      res.json({ items, page, limit, total, unreadCount });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/notifications/:id/read
   * Marque une notification comme lue. 404 si elle n'appartient pas à l'utilisateur.
   */
  public static async markAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.sub;
      if (!userId) {
        throw new UnauthorizedError();
      }

      const parsedId = idSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new BadRequestError(parsedId.error.errors.map((e) => e.message).join(', '));
      }

      const id = parsedId.data;
      const existing = await prisma.notification.findFirst({
        where: { id, userId },
        select: notificationSelect,
      });
      if (!existing) {
        throw new NotFoundError('Notification introuvable.');
      }

      const readAt = existing.readAt ?? new Date();
      await prisma.notification.updateMany({
        where: { id, userId },
        data: { readAt },
      });

      res.json({ notification: { ...existing, readAt } });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/notifications/read-all
   * Marque toutes les notifications non lues de l'utilisateur connecté.
   */
  public static async markAllAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user?.sub;
      if (!userId) {
        throw new UnauthorizedError();
      }

      const result = await prisma.notification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: new Date() },
      });

      res.json({ updated: result.count });
    } catch (err) {
      next(err);
    }
  }
}
