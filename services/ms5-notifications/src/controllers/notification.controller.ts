import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { BadRequestError, NotFoundError, UnauthorizedError } from '@forsa/common';
import { prisma } from '../config/prisma';

const MAX_LIMIT = 100;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).default(20),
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
   * GET /api/notifications?page=1&limit=20
   * Historique paginé des notifications de l'utilisateur connecté.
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
      const where = { userId };

      const [items, total] = await Promise.all([
        prisma.notification.findMany({
          where,
          select: notificationSelect,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.notification.count({ where }),
      ]);

      res.json({ items, page, limit, total });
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
        select: { id: true, readAt: true },
      });
      if (!existing) {
        throw new NotFoundError('Notification introuvable.');
      }

      const notification = await prisma.notification.update({
        where: { id },
        data: { readAt: existing.readAt ?? new Date() },
        select: notificationSelect,
      });

      res.json({ notification });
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
