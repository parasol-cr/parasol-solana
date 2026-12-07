// Challenges to a posted outcome (E4-S4, SPEC §7; D7, D11, D22). Anyone may file one during the dispute
// window with counter-evidence; files are never stored, only their SHA-256 and/or a URL. While a challenge
// is open, settlement waits; the arbiter's decision (outcome stands / overturned) is recorded by ops.
import {
  createDispute,
  getProtection,
  listDisputes,
  resolveOpenDisputes,
  updateProtectionStatus,
  type Db,
  type DisputeRecord,
} from '@parasol/db';
import { z } from 'zod';
import { jsonSafe } from './ops-api';
import type { ApiResult } from './requests-api';
import { refreshProtectionStatus, windowOf } from './settlement';
import { addressRule, isChainAddress } from './chain';

const DisputeBody = z
  .object({
    text: z.string().trim().min(10, 'Explain the challenge in at least 10 characters.').max(2000),
    url: z
      .string()
      .trim()
      .max(500)
      .url()
      .refine((u) => /^https?:\/\//i.test(u), 'The URL must start with http:// or https://.')
      .optional(),
    fileSha256: z
      .string()
      .trim()
      .regex(/^[0-9a-fA-F]{64}$/, 'fileSha256 must be 64 hexadecimal characters.')
      .transform((h) => h.toLowerCase())
      .optional(),
    from: z
      .string()
      .trim()
      .refine((a) => isChainAddress(a), addressRule())
      .optional(),
  })
  .refine((b) => b.url !== undefined || b.fileSha256 !== undefined, { message: 'Add counter-evidence: a URL, a file SHA-256, or both.' });

export function disputeJson(d: DisputeRecord) {
  return jsonSafe(d);
}

/** `GET /api/protections/:id/disputes`: every challenge of a protection, oldest first. */
export async function listDisputesApi(db: Db, requestId: bigint): Promise<ApiResult> {
  const protection = await getProtection(db, requestId);
  if (!protection) return { status: 404, body: { error: 'Protection not found.' } };
  return { status: 200, body: { disputes: (await listDisputes(db, requestId)).map(disputeJson) } };
}

/**
 * `POST /api/protections/:id/disputes`: anyone may challenge the posted outcome while its dispute window is
 * open. 400 before an outcome exists and once the window has closed.
 */
export async function submitDisputeApi(db: Db, requestId: bigint, json: unknown, now: number, fallbackWindowSeconds: number): Promise<ApiResult> {
  const protection = await getProtection(db, requestId);
  if (!protection) return { status: 404, body: { error: 'Protection not found.' } };
  const outcome = protection.outcome;
  if (!outcome) return { status: 400, body: { error: 'No outcome has been posted yet; there is nothing to dispute.', code: 'no_outcome' } };
  const endsAt = outcome.postedAt + windowOf(outcome, fallbackWindowSeconds);
  if (now >= endsAt) {
    return { status: 400, body: { error: `The dispute window closed at ${new Date(endsAt * 1000).toISOString()}.`, code: 'window_closed' } };
  }
  const parsed = DisputeBody.safeParse(json);
  if (!parsed.success) return { status: 400, body: { error: parsed.error.issues[0]?.message ?? 'Invalid challenge.', code: 'invalid' } };
  const b = parsed.data;
  const dispute = await createDispute(db, {
    requestId,
    text: b.text,
    submittedAt: now,
    ...(b.url === undefined ? {} : { url: b.url }),
    ...(b.fileSha256 === undefined ? {} : { fileSha256: b.fileSha256 }),
    ...(b.from === undefined ? {} : { submittedBy: b.from }),
  });
  if (protection.status === 'active') await updateProtectionStatus(db, requestId, 'disputed');
  return { status: 201, body: { dispute: disputeJson(dispute), disputeWindowEndsAt: endsAt } };
}

const DecisionBody = z.object({
  requestId: z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]),
  decision: z.enum(['outcome_stands', 'outcome_overturned']),
});

/**
 * `POST /api/ops/disputes`: records the arbiter's decision on the open challenges of a protection (D22).
 * 'outcome_stands' dismisses them; 'outcome_overturned' upholds them, and settlement then routes the
 * escrows by the opposite of the posted outcome. Either way the protection is active again and the next
 * settlement run moves the money (payouts to the buyer still need the arbiter's signature).
 */
export async function decideDisputesApi(db: Db, json: unknown, now: number): Promise<ApiResult> {
  const parsed = DecisionBody.safeParse(json);
  if (!parsed.success) return { status: 400, body: { error: 'Send { "requestId": "<id>", "decision": "outcome_stands" | "outcome_overturned" }.' } };
  const requestId = BigInt(parsed.data.requestId);
  const protection = await getProtection(db, requestId);
  if (!protection) return { status: 404, body: { error: 'Protection not found.' } };
  const status = parsed.data.decision === 'outcome_stands' ? 'dismissed' : 'upheld';
  const closed = await resolveOpenDisputes(db, requestId, status, now);
  if (closed.length === 0) return { status: 409, body: { error: 'This protection has no open challenge.' } };
  if (protection.status === 'disputed') await updateProtectionStatus(db, requestId, 'active');
  await refreshProtectionStatus(db, requestId);
  return { status: 200, body: { requestId: requestId.toString(), decision: parsed.data.decision, disputes: closed.map(disputeJson) } };
}
