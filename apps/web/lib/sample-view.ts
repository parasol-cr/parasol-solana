// What the test view adds to the market lists (D34, E12-S2): the sample market's requests, flagged `sample`, after the
// real ones. The commercial view never calls these.
import { listMarketApi } from './market-api';
import { listOpenRequestsApi, type ApiResult } from './requests-api';
import type { EscrowPort } from '@parasol/core';
import { getEscrow as getEscrowRecord, listRequestsByStatus, type Db } from '@parasol/db';
import { isRetiredTemplate } from './request-templates';
import { getSampleMarket, isSampleId } from './sample-market';

type Listed = Record<string, unknown>;

async function merged(real: ApiResult, sample: ApiResult, key: 'requests' | 'points'): Promise<ApiResult> {
  if (real.status !== 200 || sample.status !== 200) return real;
  const own = (real.body as Record<string, Listed[]>)[key] ?? [];
  const extra = ((sample.body as Record<string, Listed[]>)[key] ?? []).map((x) => ({ ...x, sample: true }));
  return { status: 200, body: { ...(real.body as object), [key]: [...own, ...extra] } };
}

/** `GET /api/requests` in the test view: open requests, real then sample. */
export async function listOpenRequestsWithSamples(real: ApiResult): Promise<ApiResult> {
  const { db } = await getSampleMarket();
  return merged(real, await listOpenRequestsApi(db), 'requests');
}

/** `GET /api/market` in the test view: price-map points, real then sample. */
export async function listMarketWithSamples(real: ApiResult): Promise<ApiResult> {
  const { db } = await getSampleMarket();
  return merged(real, await listMarketApi(db), 'points');
}

/**
 * The database a request id lives in: the deployment's, or the sample market's for a sample id in the test view.
 * Undefined for a sample id in the commercial view, which then answers 404 like any unknown request.
 */
export async function dbForRequest(
  id: bigint | string,
  view: 'commercial' | 'test',
  real: () => Promise<Db>,
): Promise<{ db: Db; escrow?: EscrowPort; sample: boolean } | undefined> {
  if (!isSampleId(id)) return { db: await real(), sample: false };
  if (view !== 'test') return undefined;
  const { db, escrow } = await getSampleMarket();
  return { db, escrow, sample: true };
}

/** A real request anyone can bid on now (deposit funded, auction running), for the link on sample pages. */
export async function realRequestOpenForBids(db: Db, now: number): Promise<string | undefined> {
  const open = (await listRequestsByStatus(db, 'open')).filter((r) => !isRetiredTemplate(r.templateId) && r.auctionEnd > now);
  for (const r of open.sort((a, b) => b.auctionEnd - a.auctionEnd)) {
    const deposit = r.depositEscrowId ? await getEscrowRecord(db, r.depositEscrowId) : undefined;
    if (deposit?.status === 'funded') return r.id.toString();
  }
  return undefined;
}
