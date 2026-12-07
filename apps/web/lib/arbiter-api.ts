// Resolutions the arbiter signs in their own wallet (D22, D27). The resolver has already opened the
// dispute; these functions build the resolve transaction at the moment of signing and record it once
// submitted. The /ops/arbiter page lists pending actions and drives prepare → wallet → confirm.
import { assertDistributions, type EscrowPort } from '@parasol/core';
import {
  getArbiterAction,
  getEscrow as getEscrowRecord,
  getRequest,
  listArbiterActions,
  listShares,
  markArbiterActionSubmitted,
  updateEscrow,
  withLock,
  type ArbiterActionRecord,
  type ArbiterActionStatus,
  type Db,
} from '@parasol/db';
import { distributionsJson, parseBody, signedBody } from './auction-api';
import { expectedArbiter } from './demo-config';
import { logEvent } from './log';
import { marketConfig } from './market-config';
import { refreshProtectionStatus, statusAfterResolution } from './settlement';
import type { ApiResult } from './requests-api';

const bad = (error: string): ApiResult => ({ status: 400, body: { error } });
const notFound: ApiResult = { status: 404, body: { error: 'Arbiter action not found.' } };

export function arbiterActionJson(a: ArbiterActionRecord) {
  return {
    id: a.id.toString(),
    requestId: a.requestId.toString(),
    escrowId: a.escrowId,
    purpose: a.purpose,
    distributions: distributionsJson(a.distributions),
    evidenceRef: a.evidenceRef,
    status: a.status,
    txHash: a.txHash ?? null,
    createdAt: a.createdAt,
  };
}

/** `GET /api/arbiter/actions?status=pending`. */
export async function listArbiterActionsApi(db: Db, status: string | null): Promise<ApiResult> {
  const allowed: ArbiterActionStatus[] = ['pending', 'submitted', 'cancelled'];
  if (status !== null && !allowed.includes(status as ArbiterActionStatus)) return bad('status must be pending, submitted or cancelled');
  const all = await listArbiterActions(db, status ? { status: status as ArbiterActionStatus } : {});
  // Demo requests (D36) are resolved by the demo arbiter on the server; the arbiter's queue lists real ones only.
  const actions = [];
  for (const a of all) if (!(await getRequest(db, a.requestId))?.demo) actions.push(a);
  return { status: 200, body: { arbiter: marketConfig().arbiter, actions: actions.map(arbiterActionJson) } };
}

/** Parties an escrow of this request may pay (SPEC §13): platform, buyer, the escrow's funder and accepted backers. */
async function allowedRecipients(db: Db, a: ArbiterActionRecord, funder: string): Promise<string[]> {
  const r = await getRequest(db, a.requestId);
  if (!r) throw new Error(`request ${a.requestId} not found`);
  const backers = (await listShares(db, a.requestId)).map((s) => s.backer);
  return [marketConfig().platform, r.buyer, funder, ...backers];
}

/** `POST /api/arbiter/actions/:id/prepare`: re-checks the recipients and returns a fresh unsigned resolve transaction. */
export async function prepareArbiterActionApi(db: Db, escrow: EscrowPort, id: bigint): Promise<ApiResult> {
  const a = await getArbiterAction(db, id);
  if (!a) return notFound;
  if (a.status !== 'pending') return { status: 409, body: { error: `This action is already ${a.status}.` } };
  const record = await getEscrowRecord(db, a.escrowId);
  if (!record) return bad(`Escrow ${a.escrowId} is unknown.`);
  const state = await escrow.get(a.escrowId);
  if (state.status !== 'disputed') return { status: 409, body: { error: `Escrow ${a.escrowId} is ${state.status}, not disputed.` } };
  try {
    assertDistributions(a.distributions, state.funded, await allowedRecipients(db, a, record.funder));
  } catch (e) {
    return bad(`Refusing to prepare this resolution: ${(e as Error).message}.`);
  }
  const tx = await escrow.prepareResolve(a.escrowId, a.distributions);
  return { status: 200, body: { action: arbiterActionJson(a), tx } };
}

/** `POST /api/arbiter/actions/:id/confirm`: submits the arbiter-signed resolution and records it. */
export async function confirmArbiterActionApi(db: Db, escrow: EscrowPort, id: bigint, json: unknown): Promise<ApiResult> {
  const p = parseBody(signedBody, json);
  if (!p.ok) return p.res;
  const { tx, signedXdr } = p.data;
  return withLock(db, `arbiter-action:${id}`, async (dbx) => {
    const a = await getArbiterAction(dbx, id);
    if (!a) return notFound;
    if (a.status !== 'pending') return { status: 409, body: { error: `This action is already ${a.status}.` } };
    const request = await getRequest(dbx, a.requestId);
    if (tx.escrowId !== a.escrowId || tx.action !== 'resolve' || !request || tx.signer !== expectedArbiter(request, marketConfig().arbiter)) {
      return bad('This transaction does not resolve this escrow from the arbiter wallet.');
    }
    const record = await getEscrowRecord(dbx, a.escrowId);
    if (!record) return bad(`Escrow ${a.escrowId} is unknown.`);
    let txHash: string;
    try {
      txHash = await escrow.submitSigned(tx, signedXdr);
    } catch (e) {
      return bad(`The escrow did not accept the signed resolution: ${(e as Error).message}. Prepare a fresh one and sign again.`);
    }
    const state = await escrow.get(a.escrowId);
    // Same bookkeeping as the /ops/arbiter path: record what was paid, then let the protection move on.
    const paid = state.payouts.length > 0 ? state.payouts : a.distributions;
    await updateEscrow(dbx, a.escrowId, { status: record.kind === 'bid' ? statusAfterResolution(record, paid) : state.status, funded: state.funded });
    const done = await markArbiterActionSubmitted(dbx, id, txHash);
    logEvent('arbiter.resolved', { protectionId: a.requestId, actionId: id, escrowId: a.escrowId, txHash, evidenceRef: a.evidenceRef });
    await refreshProtectionStatus(dbx, a.requestId);
    return { status: 200, body: { action: arbiterActionJson(done) } };
  });
}
