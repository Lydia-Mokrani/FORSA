import { resolveBusinessEventKey } from '../src/events/event-key';

const SHOP_ID = '33333333-3333-4333-8333-333333333333';
const OCCURRED_AT = '2026-12-04T12:00:00.000Z';

function makeEvent(type: string, payload: Record<string, unknown>) {
  return { type, name: type, occurredAt: OCCURRED_AT, payload, data: payload };
}

describe('resolveBusinessEventKey', () => {
  it('doit utiliser decidedAt pour approved et rejected', () => {
    expect(
      resolveBusinessEventKey(
        makeEvent('merchant.approved', {
          shopId: SHOP_ID,
          decidedAt: '2026-12-04T10:00:00.000Z',
          suspendedAt: '2026-12-04T09:00:00.000Z',
        })
      )
    ).toBe(`business:merchant.approved:${SHOP_ID}:2026-12-04T10:00:00.000Z`);

    expect(
      resolveBusinessEventKey(
        makeEvent('merchant.rejected', { shopId: SHOP_ID, decidedAt: '2026-12-04T10:30:00.000Z' })
      )
    ).toBe(`business:merchant.rejected:${SHOP_ID}:2026-12-04T10:30:00.000Z`);
  });

  it('doit utiliser suspendedAt pour suspended, pas decidedAt', () => {
    expect(
      resolveBusinessEventKey(
        makeEvent('merchant.suspended', {
          shopId: SHOP_ID,
          decidedAt: '2026-12-04T09:00:00.000Z',
          suspendedAt: '2026-12-04T11:00:00.000Z',
        })
      )
    ).toBe(`business:merchant.suspended:${SHOP_ID}:2026-12-04T11:00:00.000Z`);
  });

  it('doit utiliser reactivatedAt pour reactivated même si suspendedAt est présent', () => {
    expect(
      resolveBusinessEventKey(
        makeEvent('merchant.reactivated', {
          shopId: SHOP_ID,
          suspendedAt: '2026-12-04T09:00:00.000Z',
          reactivatedAt: '2026-12-04T13:00:00.000Z',
        })
      )
    ).toBe(`business:merchant.reactivated:${SHOP_ID}:2026-12-04T13:00:00.000Z`);
  });

  it('doit retomber sur occurredAt quand l’horodatage de décision manque', () => {
    expect(
      resolveBusinessEventKey(makeEvent('merchant.reactivated', { shopId: SHOP_ID }))
    ).toBe(`business:merchant.reactivated:${SHOP_ID}:${OCCURRED_AT}`);
  });
});
