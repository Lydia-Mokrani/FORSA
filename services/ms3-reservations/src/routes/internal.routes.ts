// Internal (service-to-service) routes for MS3.
// MUST NOT be exposed through Traefik: index.ts mounts this router on `/internal`
// and Consul only advertises `/api/reservations` as a Traefik prefix.
import { Router, Request, Response } from 'express';
import { requireInternalKey } from '@forsa/common';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { ReservationService } from '../services/reservation.service';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function parseLimit(raw: unknown): number {
  const n = parseInt(String(raw ?? DEFAULT_LIMIT), 10);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

export function createInternalRouter(): Router {
  const router = Router();

  // Shared secret — same header as MS2 internal routes.
  router.use(requireInternalKey(config.internalApiKey));

  /**
   * GET /internal/reservations/picked-up?since=<ISO8601>&limit=<1..100>
   * Backfill / reconciliation feed for consumers that missed reservation.picked_up.
   */
  router.get('/reservations/picked-up', async (req: Request, res: Response, next) => {
    try {
      const limit = parseLimit(req.query.limit);
      const sinceRaw = req.query.since ? String(req.query.since) : null;
      const since = sinceRaw ? new Date(sinceRaw) : new Date(0);

      if (Number.isNaN(since.getTime())) {
        res.status(400).json({ error: 'INVALID_SINCE', message: 'since must be an ISO 8601 date' });
        return;
      }

      const rows = await prisma.reservation.findMany({
        where: { status: 'PICKED_UP', pickedUpAt: { gt: since } },
        orderBy: { pickedUpAt: 'asc' },
        take: limit + 1,
      });

      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;

      const data = page.map((r) => ({
        reservationId: r.id,
        customerId: r.customerId,
        customerEmail: r.customerEmail,
        customerName: r.customerName,
        shopId: r.shopId,
        offerId: r.offerId,
        quantity: r.quantity,
        completedAt: (r.pickedUpAt ?? r.updatedAt).toISOString(),
      }));

      const nextSince = data.length ? data[data.length - 1].completedAt : since.toISOString();

      res.json({
        data,
        pagination: {
          since: since.toISOString(),
          limit,
          nextSince,
          hasMore,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /internal/reservations/:id/republish
   * Republishes reservation.picked_up with the SAME deterministic eventId.
   */
  router.post('/reservations/:id/republish', async (req: Request, res: Response, next) => {
    try {
      const result = await ReservationService.republishPickedUp(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
