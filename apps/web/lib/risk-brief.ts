// Risk brief for the request page (SPEC §8, D17, E8). Server only. Builds the facts JSON from the stored fixture
// that covers the request (the same input the "market price vs history" chart reads), adds the clearing rates of
// nearby cleared requests on the same template, and asks `writeBrief` for the text. Without ANTHROPIC_API_KEY the
// result is the deterministic template text, labelled "Template". Never throws: no covering data means no brief.
import { haversineM } from '@parasol/core';
import { listProtections, getRequest, type Db } from '@parasol/db';
import { buildFacts, type RiskFacts } from '@parasol/resolver';
import { writeBrief, type Brief } from './ai/brief';
import { factsInputFor, type HistoryRequest } from './market-history';

if (typeof window !== 'undefined') throw new Error('lib/risk-brief is server only');

/** "Nearby" for clearing rates: same template within this distance of the request's point. */
export const NEARBY_CLEARING_RADIUS_KM = 50;
const MICRO = 1_000_000;

export type RiskBriefView = { brief: Brief; facts: RiskFacts; provenance: { sourceUrls: string[]; retrievedAtUtc: string } };

/** Clearing rates (bps) of other cleared requests on the same template near the point. */
export async function nearbyClearingRatesBps(db: Db, r: { id: bigint; templateId: string; lat: number; lon: number }): Promise<number[]> {
  const rates: number[] = [];
  for (const p of await listProtections(db)) {
    if (p.requestId === r.id) continue;
    const other = await getRequest(db, p.requestId);
    if (!other || other.templateId !== r.templateId) continue;
    const d = haversineM([r.lon, r.lat], [other.lonMicro / MICRO, other.latMicro / MICRO]);
    if (d <= NEARBY_CLEARING_RADIUS_KM * 1000) rates.push(p.clearingRateBps);
  }
  return rates.sort((a, b) => a - b);
}

// One brief per request and facts: the AI call is slow and the facts only change when a nearby request clears.
const cache = new Map<string, Promise<Brief>>();
const CACHE_MAX = 200;

/** The brief for a request, or null when no stored public data covers its point. */
export async function riskBriefFor(db: Db, id: bigint, r: HistoryRequest): Promise<RiskBriefView | null> {
  try {
    const input = factsInputFor(r);
    if (!input) return null;
    const rates = await nearbyClearingRatesBps(db, { id, templateId: r.templateId, lat: r.lat, lon: r.lon });
    const { facts, provenance } = buildFacts({ ...input, nearbyClearingRatesBps: rates, nearbyRadiusKm: NEARBY_CLEARING_RADIUS_KM });
    const key = `${id}:${JSON.stringify(facts)}`;
    let brief = cache.get(key);
    if (!brief) {
      brief = writeBrief(facts);
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
      cache.set(key, brief);
    }
    return { brief: await brief, facts, provenance: { sourceUrls: provenance.sourceUrls, retrievedAtUtc: provenance.retrievedAtUtc } };
  } catch (e) {
    console.warn('[risk-brief]', (e as Error).message);
    return null;
  }
}
