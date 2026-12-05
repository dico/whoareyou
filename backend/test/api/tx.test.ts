// withTx: events go out only after commit, and never for rolled-back work.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { on } from '../../src/events/bus.ts';
import { systemCtx, type Ctx } from '../../src/platform/ctx.ts';
import { withTx } from '../../src/platform/tx.ts';
import { createFamily, db, settle } from './helpers.ts';

let ctx: Ctx;

beforeAll(async () => {
  const fam = await createFamily(['Ola']);
  ctx = systemCtx(fam.tenantId);
});

afterAll(async () => {
  await db.destroy();
});

const label = (name: string) => db('labels').where({ tenant_id: ctx.tenantId, name }).first();

describe('withTx', () => {
  it('publishes after commit, when the change is visible to everyone', async () => {
    const seen: { rowVisible: boolean }[] = [];
    const off = on('v1.changed', async (e) => {
      if (e.data.area === 'tx-commit') seen.push({ rowVisible: Boolean(await label('tx-commit')) });
    });

    const result = await withTx(ctx, async (tx, emit) => {
      await tx('labels').insert({ tenant_id: ctx.tenantId, name: 'tx-commit' });
      emit('v1.changed', { area: 'tx-commit' });
      expect(seen).toEqual([]); // not yet: still inside the transaction
      return 'done';
    });

    expect(result).toBe('done');
    await vi.waitFor(() => expect(seen).toEqual([{ rowVisible: true }]));
    off();
  });

  it('sends nothing and keeps nothing when the work throws', async () => {
    const handler = vi.fn();
    const off = on('v1.changed', handler);

    await expect(
      withTx(ctx, async (tx, emit) => {
        await tx('labels').insert({ tenant_id: ctx.tenantId, name: 'tx-rollback' });
        emit('v1.changed', { area: 'tx-rollback' });
        throw new Error('validation failed halfway');
      })
    ).rejects.toThrow('validation failed halfway');

    await settle(100);
    expect(handler).not.toHaveBeenCalled();
    expect(await label('tx-rollback')).toBeUndefined();
    off();
  });
});
