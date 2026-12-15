import { ApiError } from './api/api-error';
import { WriteAction } from './write-action';

describe('WriteAction', () => {
  it('reuses the requestId for a retry and drops it after success', async () => {
    const a = new WriteAction({ what: 'Saving' });
    const ids: string[] = [];
    expect(await a.run(async (id) => { ids.push(id); throw new ApiError({ code: 'BUSY', message: 'busy' }); })).toBe(false);
    expect(a.error()).not.toBe('');
    expect(await a.run(async (id) => { ids.push(id); })).toBe(true);
    expect(ids[0]).toBe(ids[1]);
    expect(a.requestId()).toBeNull();
    expect(a.error()).toBe('');
  });

  it('starts a new request after reset', async () => {
    const a = new WriteAction({ what: 'Saving', requestId: 'kept' });
    const ids: string[] = [];
    await a.run(async (id) => { ids.push(id); throw new Error('x'); });
    a.reset();
    await a.run(async (id) => { ids.push(id); });
    expect(ids[0]).toBe('kept');
    expect(ids[1]).not.toBe('kept');
  });

  it('shows nothing for SESSION_EXPIRED and keeps the id', async () => {
    const a = new WriteAction({ what: 'Saving', requestId: 'r1' });
    await a.run(async () => { throw new ApiError({ code: 'SESSION_EXPIRED', message: 'expired' }); });
    expect(a.error()).toBe('');
    expect(a.requestId()).toBe('r1');
  });

  it('ignores a tap while busy', async () => {
    const a = new WriteAction({ what: 'Saving' });
    let release!: () => void;
    const first = a.run(() => new Promise<void>((r) => (release = r)));
    expect(await a.run(async () => undefined)).toBe(false);
    release();
    expect(await first).toBe(true);
  });
});
