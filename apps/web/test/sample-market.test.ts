// The test view's sample market (D34, E12-S2): built through the real flows on its own in-memory database.
import { getProtection, listRequestsByStatus } from '@parasol/db';
import { describe, expect, it } from 'vitest';
import { getSampleMarket, isSampleId, SAMPLE_ID_MIN } from '../lib/sample-market';

describe('sample market', () => {
  it('builds 22 requests in every state, numbered from SAMPLE_ID_MIN', async () => {
    const now = Math.floor(Date.now() / 1000);
    const { db } = await getSampleMarket(now);
    const byStatus: Record<string, number> = {};
    const all = [];
    for (const status of ['open', 'cleared', 'unfilled', 'cancelled'] as const) {
      const rows = await listRequestsByStatus(db, status);
      byStatus[status] = rows.length;
      all.push(...rows);
    }
    expect(all).toHaveLength(22);
    expect(byStatus).toMatchObject({ open: 10, cleared: 10, unfilled: 2 });
    expect(all.every((r) => isSampleId(r.id) && r.id >= SAMPLE_ID_MIN)).toBe(true);
    expect(all.filter((r) => r.status === 'open').every((r) => r.auctionEnd > now)).toBe(true);

    const protections = await Promise.all(all.filter((r) => r.status === 'cleared').map((r) => getProtection(db, r.id)));
    const statuses = protections.map((p) => p?.status).sort();
    expect(statuses.filter((s) => s === 'active')).toHaveLength(6);
    expect(statuses.filter((s) => s === 'triggered')).toHaveLength(2);
    expect(statuses.filter((s) => s === 'expired')).toHaveLength(2);
  }, 120_000);

  it('never treats a real request id as a sample', () => {
    expect(isSampleId(1n)).toBe(false);
    expect(isSampleId('3')).toBe(false);
    expect(isSampleId(SAMPLE_ID_MIN.toString())).toBe(true);
    // Hosted real requests start at ID_FLOOR (1,000,000): they must never read as samples.
    expect(isSampleId('1000000')).toBe(false);
    expect(isSampleId('9001')).toBe(false);
    expect(isSampleId('abc')).toBe(false);
  });
});
