// `GET /api/market`: the price map's points (home screen). Open requests carry their best funded bid (the lowest rate
// a backer has locked capital for), cleared ones their clearing rate. Reads only; bids count once their escrow is funded.
import { getProtection, listBids, listEscrows, listRequestsByStatus, type Db } from '@parasol/db';
import { isRetiredTemplate } from './request-templates';
import { toJson, type ApiResult } from './requests-api';

export type MarketPointJson = {
  id: string;
  status: 'open' | 'cleared';
  templateId: string;
  lat: string;
  lon: string;
  limit: string;
  maxRateBps: number;
  auctionEnd: number;
  exposureKind: string;
  replay: boolean;
  /** Clearing rate (cleared) or best funded bid (open); null while open with no funded bid. */
  rateBps: number | null;
  fundedBids: number;
};

async function bestFundedBid(db: Db, requestId: bigint): Promise<{ best: number | null; count: number }> {
  const funded = new Set(
    (await listEscrows(db, requestId)).filter((e) => e.kind === 'bid' && e.status !== 'created' && e.bidId !== undefined).map((e) => e.bidId!.toString()),
  );
  const rates = (await listBids(db, requestId)).filter((b) => funded.has(b.id.toString())).map((b) => b.rateBps);
  return { best: rates.length ? Math.min(...rates) : null, count: rates.length };
}

export async function listMarketApi(db: Db): Promise<ApiResult> {
  const points: MarketPointJson[] = [];
  for (const status of ['open', 'cleared'] as const) {
    for (const r of await listRequestsByStatus(db, status)) {
      if (isRetiredTemplate(r.templateId) || r.demo) continue; // E10-S1 and D36: out of public discovery
      const j = toJson(r);
      const base = {
        id: j.id,
        status,
        templateId: j.templateId,
        lat: j.lat,
        lon: j.lon,
        limit: j.limit,
        maxRateBps: j.maxRateBps,
        auctionEnd: j.auctionEnd,
        exposureKind: j.exposure.kind,
        replay: j.replay,
      };
      if (status === 'cleared') {
        const p = await getProtection(db, r.id);
        points.push({ ...base, rateBps: p ? p.clearingRateBps : null, fundedBids: p ? p.shares.length : 0 });
      } else {
        const { best, count } = await bestFundedBid(db, r.id);
        points.push({ ...base, rateBps: best, fundedBids: count });
      }
    }
  }
  // A cleared request without a protection row cannot be priced; leave it off the price map rather than guess.
  return { status: 200, body: { points: points.filter((p) => p.status === 'open' || p.rateBps !== null) } };
}
