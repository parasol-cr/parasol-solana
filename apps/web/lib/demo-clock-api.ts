// GET/POST /api/demo-clock (D29, pending approval): read and switch the test-network demo clock.
// Only on STELLAR_NETWORK=testnet with DEMO_CLOCK_ENABLED=1; otherwise both answer 404 and the clock is real.
import { z } from 'zod';
import { demoClockAvailable, demoClockState, realNowSeconds, updateDemoClock, type DemoClockState } from './demo-clock';
import type { ApiResult } from './requests-api';

/** Earliest demo time accepted (the oldest recorded event, Nicoya 2012, is after it). */
export const DEMO_CLOCK_MIN = 946_684_800; // 2000-01-01T00:00:00Z

const body = z
  .object({
    enabled: z.boolean('must be true or false'),
    at: z.number().int('must be whole unix seconds').min(DEMO_CLOCK_MIN, 'must be on or after 2000-01-01').optional(),
  })
  .strict();

const UNAVAILABLE: ApiResult = { status: 404, body: { available: false, error: 'The demo clock is only available on the test network with DEMO_CLOCK_ENABLED=1.' } };

export function demoClockJson(s: DemoClockState) {
  return { ...s, nowIso: new Date(s.now * 1000).toISOString() };
}

export async function getDemoClockApi(): Promise<ApiResult> {
  if (!demoClockAvailable()) return UNAVAILABLE;
  return { status: 200, body: demoClockJson(await demoClockState()) };
}

/**
 * Switches the clock. `at` is clamped to real time: demo time never runs ahead of the real clock, so it
 * can replay the past but never settle a live protection early.
 */
export async function setDemoClockApi(json: unknown): Promise<ApiResult> {
  if (!demoClockAvailable()) return UNAVAILABLE;
  const parsed = body.safeParse(json);
  if (!parsed.success) {
    return { status: 400, body: { error: parsed.error.issues.map((i) => (i.path.length ? `${i.path.join('.')} ${i.message}` : i.message)).join('; ') } };
  }
  const { enabled, at } = parsed.data;
  const state = await updateDemoClock(at === undefined ? { enabled } : { enabled, at: Math.min(at, realNowSeconds()) });
  return { status: 200, body: demoClockJson(state) };
}
