// JSON API for the resolver's operations (E1-S4, E1-S5). Route handlers stay thin (D25): they check the
// resolver token and call these functions, which tests run on PGlite with the in-memory escrow.
import type { EscrowPort } from '@parasol/core';
import type { Db } from '@parasol/db';
import type { ResolverFixtures } from '@parasol/resolver';
import { z } from 'zod';
import type { ApiResult } from './requests-api';
import { postProtectionOutcome, settleProtection } from './settlement';

/** Turns bigint into decimal strings so any result can be sent as JSON. */
export function jsonSafe<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)));
}

const Body = z.object({ requestId: z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]) });

function parseRequestId(json: unknown): bigint | ApiResult {
  const r = Body.safeParse(json);
  if (!r.success) return { status: 400, body: { error: 'Send { "requestId": "<protection id>" }.' } };
  return BigInt(r.data.requestId);
}

const STATUS = { not_found: 404, already_posted: 409, not_active: 409, term_running: 409, insufficient_data: 422 } as const;

export async function postOutcomeApi(db: Db, json: unknown, now: number, fixtures: ResolverFixtures, windowSeconds: number): Promise<ApiResult> {
  const id = parseRequestId(json);
  if (typeof id !== 'bigint') return id;
  const r = await postProtectionOutcome(db, id, now, fixtures, windowSeconds);
  if (!r.ok) return { status: STATUS[r.code], body: { error: r.message, code: r.code } };
  return { status: 201, body: { requestId: id.toString(), outcome: jsonSafe(r.outcome), sourceUrl: r.sourceUrl } };
}

export async function settleApi(db: Db, escrow: EscrowPort, json: unknown, now: number, windowSeconds: number): Promise<ApiResult> {
  const id = parseRequestId(json);
  if (typeof id !== 'bigint') return id;
  try {
    const report = await settleProtection(db, escrow, id, now, windowSeconds);
    return { status: 200, body: jsonSafe(report) };
  } catch (e) {
    return { status: 404, body: { error: (e as Error).message } };
  }
}
