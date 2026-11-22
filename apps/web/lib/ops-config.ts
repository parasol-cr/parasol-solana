// Server-only settings for the resolver and the arbiter flow (SPEC §7, §13; D22). Never sent to the browser.
import { timingSafeEqual } from 'node:crypto';
import { DISPUTE_WINDOW_SECONDS } from '@parasol/core';

/** Dispute window in seconds: 72 h by default (SPEC §7); minutes on the test network via DISPUTE_WINDOW_SECONDS. */
export function disputeWindowSeconds(): number {
  const raw = process.env.DISPUTE_WINDOW_SECONDS;
  if (raw === undefined || raw === '') return DISPUTE_WINDOW_SECONDS;
  const v = Number(raw);
  if (!Number.isSafeInteger(v) || v < 0) throw new Error('DISPUTE_WINDOW_SECONDS must be a non-negative integer');
  return v;
}

/**
 * True if `token` equals RESOLVER_TOKEN. Fails closed: with no token configured, nothing is authorised.
 * Constant-time comparison so the token cannot be guessed byte by byte.
 */
export function isResolverToken(token: string | null | undefined): boolean {
  const expected = process.env.RESOLVER_TOKEN;
  if (!expected || !token) return false;
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reads `Authorization: Bearer <token>` and checks it against RESOLVER_TOKEN. */
export function isResolverRequest(req: Request): boolean {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '');
  return isResolverToken(m?.[1]?.trim());
}

/** The arbiter's public address (a person's Varial wallet in v1, D22). */
export function arbiterAddress(): string {
  return process.env.ARBITER_ADDRESS ?? 'arbiter';
}

export function escrowAdapterName(): string {
  return process.env.ESCROW_ADAPTER ?? 'memory';
}
