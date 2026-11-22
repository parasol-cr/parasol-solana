// The rule clock (D29, pending approval): the "now" Parasol's own rule checks use (auction end, waiting
// period, bids, clearing, outcomes, dispute window). On the test network with DEMO_CLOCK_ENABLED=1 an
// operator can switch on a demo clock that runs from a chosen past date, to replay recorded events.
// Off, or anywhere else, the rule clock is real time. Stellar transaction time bounds are never shifted:
// Trustless Work builds them from real time.
import { getDemoClockSetting, setDemoClockSetting, type Db } from '@parasol/db';
import { getDb } from './db';

export const realNowSeconds = (): number => Math.floor(Date.now() / 1000);

/** The demo clock exists only on the test network and only when the flag is set. */
export function demoClockAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.STELLAR_NETWORK === 'testnet' && env.DEMO_CLOCK_ENABLED === '1';
}

export type DemoClockState = {
  available: boolean;
  enabled: boolean;
  /** Demo time minus real time, whole seconds. 0 when off. */
  offsetSeconds: number;
  /** The rule clock and real time, unix seconds. */
  now: number;
  realNow: number;
  updatedAt?: number;
};

// The setting is read on every rule check; keep it for a moment so a page with several reads costs one query.
const CACHE_MS = 2_000;
type Cache = { db: Db; at: number; enabled: boolean; offsetSeconds: number; updatedAt?: number };
let cache: Cache | undefined;

/** Forget the cached setting (after a change, and in tests). */
export function clearDemoClockCache(): void {
  cache = undefined;
}

async function readSetting(): Promise<Omit<Cache, 'db' | 'at'>> {
  const db = await getDb();
  const t = performance.now();
  if (cache && cache.db === db && t - cache.at < CACHE_MS) return cache;
  const s = await getDemoClockSetting(db);
  cache = { db, at: t, enabled: s.enabled, offsetSeconds: s.offsetSeconds, ...(s.updatedAt !== undefined ? { updatedAt: s.updatedAt } : {}) };
  return cache;
}

/** The demo clock as pages and the widget see it. Never touches the database when the clock is unavailable. */
export async function demoClockState(): Promise<DemoClockState> {
  const realNow = realNowSeconds();
  if (!demoClockAvailable()) return { available: false, enabled: false, offsetSeconds: 0, now: realNow, realNow };
  const s = await readSetting();
  const offsetSeconds = s.enabled ? s.offsetSeconds : 0;
  return {
    available: true,
    enabled: s.enabled,
    offsetSeconds,
    now: realNow + offsetSeconds,
    realNow,
    ...(s.updatedAt !== undefined ? { updatedAt: s.updatedAt } : {}),
  };
}

/** The rule clock in unix seconds: real time, or demo time while the demo clock is on. */
export async function ruleNow(): Promise<number> {
  return (await demoClockState()).now;
}

/**
 * Switches the demo clock. `at` (unix seconds) sets the demo time, which then keeps running; without it the
 * stored offset is kept. Throws when the clock is unavailable; callers check `demoClockAvailable()` first.
 */
export async function updateDemoClock(input: { enabled: boolean; at?: number }): Promise<DemoClockState> {
  if (!demoClockAvailable()) throw new Error('demo clock unavailable');
  const db = await getDb();
  const current = await getDemoClockSetting(db);
  const offsetSeconds = input.at === undefined ? current.offsetSeconds : input.at - realNowSeconds();
  await setDemoClockSetting(db, { enabled: input.enabled, offsetSeconds });
  clearDemoClockCache();
  return demoClockState();
}
