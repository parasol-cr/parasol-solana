// `GET /api/stats`: the market's key figures for the home screen (E12-S3), from the same rows every other screen reads.
// Integer arithmetic only (SPEC §1): amounts in base units as bigint, rates in basis points.
import { getProtection, listBids, listEscrows, listRequestsByStatus, schema, type Db } from '@parasol/db';
import { isRetiredTemplate } from './request-templates';

const DAY = 86_400;
export const ACTIVITY_DAYS = 30;

export type MarketStats = {
  openRequests: number;
  openLimit: bigint;
  /** Capacity locked in funded bid escrows on open requests. */
  fundedCapacity: bigint;
  activeProtections: number;
  protectedAmount: bigint;
  settledProtections: number;
  triggeredProtections: number;
  paidOut: bigint;
  /** Sum of filledLimit × clearingRateBps over every cleared protection, for a limit-weighted average rate. */
  rateWeight: bigint;
  clearedLimit: bigint;
  backers: string[];
  /** Requests listed per day, oldest first, over the last ACTIVITY_DAYS days (today last). */
  listedPerDay: number[];
};

export function emptyStats(): MarketStats {
  return {
    openRequests: 0, openLimit: 0n, fundedCapacity: 0n, activeProtections: 0, protectedAmount: 0n, settledProtections: 0,
    triggeredProtections: 0, paidOut: 0n, rateWeight: 0n, clearedLimit: 0n, backers: [], listedPerDay: Array(ACTIVITY_DAYS).fill(0),
  };
}

export async function marketStats(db: Db, now: number): Promise<MarketStats> {
  const s = emptyStats();
  const backers = new Set<string>();
  for (const r of await listRequestsByStatus(db, 'open')) {
    if (isRetiredTemplate(r.templateId) || r.demo) continue; // demo requests (D36) never count
    s.openRequests += 1;
    s.openLimit += r.limit;
    const funded = new Set((await listEscrows(db, r.id)).filter((e) => e.kind === 'bid' && e.status === 'funded').map((e) => e.bidId?.toString()));
    for (const b of await listBids(db, r.id)) {
      if (!funded.has(b.id.toString())) continue;
      s.fundedCapacity += b.capacity;
      backers.add(b.backer);
    }
  }
  for (const r of await listRequestsByStatus(db, 'cleared')) {
    if (r.demo) continue;
    const p = await getProtection(db, r.id);
    if (!p) continue;
    for (const share of p.shares) backers.add(share.backer);
    s.rateWeight += p.filledLimit * BigInt(p.clearingRateBps);
    s.clearedLimit += p.filledLimit;
    if (p.status === 'active' || p.status === 'disputed') {
      s.activeProtections += 1;
      s.protectedAmount += p.filledLimit;
    } else {
      s.settledProtections += 1;
      if (p.status === 'triggered') {
        s.triggeredProtections += 1;
        s.paidOut += p.filledLimit;
      }
    }
  }
  s.backers = [...backers];
  const today = Math.floor(now / DAY);
  for (const row of await db.select({ createdAt: schema.requests.createdAt, demo: schema.requests.demo }).from(schema.requests)) {
    if (row.demo) continue; // demo requests (D36) never count
    const age = today - Math.floor(row.createdAt.getTime() / 1000 / DAY);
    if (age >= 0 && age < ACTIVITY_DAYS) s.listedPerDay[ACTIVITY_DAYS - 1 - age]! += 1;
  }
  return s;
}

/** Adds two snapshots (the deployment's market and, in the test view, the sample market). */
export function addStats(a: MarketStats, b: MarketStats): MarketStats {
  return {
    openRequests: a.openRequests + b.openRequests,
    openLimit: a.openLimit + b.openLimit,
    fundedCapacity: a.fundedCapacity + b.fundedCapacity,
    activeProtections: a.activeProtections + b.activeProtections,
    protectedAmount: a.protectedAmount + b.protectedAmount,
    settledProtections: a.settledProtections + b.settledProtections,
    triggeredProtections: a.triggeredProtections + b.triggeredProtections,
    paidOut: a.paidOut + b.paidOut,
    rateWeight: a.rateWeight + b.rateWeight,
    clearedLimit: a.clearedLimit + b.clearedLimit,
    backers: [...new Set([...a.backers, ...b.backers])],
    listedPerDay: a.listedPerDay.map((n, i) => n + (b.listedPerDay[i] ?? 0)),
  };
}

/** JSON for the home screen: amounts as decimal strings, the average clearing rate weighted by limit. */
export function statsJson(s: MarketStats) {
  return {
    openRequests: s.openRequests,
    openLimit: s.openLimit.toString(),
    fundedCapacity: s.fundedCapacity.toString(),
    activeProtections: s.activeProtections,
    protectedAmount: s.protectedAmount.toString(),
    settledProtections: s.settledProtections,
    triggeredProtections: s.triggeredProtections,
    paidOut: s.paidOut.toString(),
    avgClearingRateBps: s.clearedLimit > 0n ? Number(s.rateWeight / s.clearedLimit) : null,
    backers: s.backers.length,
    listedPerDay: s.listedPerDay,
  };
}
export type MarketStatsJson = ReturnType<typeof statsJson>;
