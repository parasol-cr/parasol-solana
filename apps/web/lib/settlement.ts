// Outcome posting (E1-S4) and escrow routing after the dispute window (E1-S5): SPEC §7, D11, D19, D22.
// The rules live in @parasol/core (`settleShare`, `assertDistributions`); this file wires them to the
// database and the escrow port. Fail closed everywhere: no data → no outcome; not 'final' → nothing moves.
import { assertDistributions, payoutWaitReason, settleShare, type AccessRules, type Distribution, type EscrowPort, type Outcome } from '@parasol/core';
import {
  createArbiterAction,
  getEscrowByBid,
  getOutcome,
  getProtection,
  getRequest,
  listArbiterActions,
  listDisputes,
  listEscrows,
  postOutcome,
  updateEscrow,
  updateProtectionStatus,
  type Db,
  type DisputeRecord,
  type EscrowRecord,
  type EscrowStatus,
  type OutcomeRecord,
  type ProtectionRequestRecord,
} from '@parasol/db';
import { resolveProtection, type Resolution, type ResolverFixtures } from '@parasol/resolver';
import { accessConfig, verifyStellarSignature } from './config';
import { logEvent, type Step } from './log';

const iso = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString();

/** Runs the protection's template adapter over the stored data, without storing anything. */
export function evaluateRequest(request: ProtectionRequestRecord, fixtures: ResolverFixtures): Resolution {
  const input = {
    templateId: request.templateId,
    point: [request.lonMicro / 1_000_000, request.latMicro / 1_000_000] as [number, number],
    params: request.params,
    termStartUtc: iso(request.termStart),
    termEndUtc: iso(request.termEnd),
  };
  return resolveProtection(request.threshold === undefined ? input : { ...input, threshold: request.threshold }, fixtures);
}

export type PostOutcomeResult =
  | { ok: true; outcome: OutcomeRecord; sourceUrl: string }
  | { ok: false; code: 'not_found' | 'already_posted' | 'not_active' | 'insufficient_data' | 'term_running'; message: string };

/**
 * Posts the outcome of one protection (E1-S4): runs the adapter, stores the outcome with its evidence and
 * fixes the end of the dispute window. Nothing is stored when the data are incomplete (SPEC §1 invariant 4),
 * or when nothing triggered and the term is still running.
 */
export async function postProtectionOutcome(
  db: Db,
  requestId: bigint,
  now: number,
  fixtures: ResolverFixtures,
  disputeWindowSeconds: number,
): Promise<PostOutcomeResult> {
  const request = await getRequest(db, requestId);
  const protection = request && (await getProtection(db, requestId));
  if (!request || !protection) return { ok: false, code: 'not_found', message: `protection ${requestId} not found` };
  if (protection.outcome) return { ok: false, code: 'already_posted', message: 'an outcome is already posted for this protection' };
  if (protection.status !== 'active') return { ok: false, code: 'not_active', message: `protection is ${protection.status}` };

  const resolution = evaluateRequest(request, fixtures);
  if (resolution.status === 'insufficient_data') {
    return { ok: false, code: 'insufficient_data', message: `no outcome: ${resolution.reason}` };
  }
  const r = resolution.outcome;
  if (!r.triggered && now < request.termEnd) {
    return { ok: false, code: 'term_running', message: 'not triggered so far and the term has not ended' };
  }
  const outcome: Outcome = {
    triggered: r.triggered,
    evidenceRef: r.evidenceRef,
    dataVersion: r.dataVersion,
    dataSha256: r.dataSha256,
    retrievedAtUtc: r.retrievedAtUtc,
    postedAt: now,
  };
  if (r.observedValue !== undefined) outcome.observedValue = r.observedValue;
  if (r.windowStartUtc !== undefined) outcome.windowStartUtc = r.windowStartUtc;
  if (r.windowEndUtc !== undefined) outcome.windowEndUtc = r.windowEndUtc;
  const stored = await postOutcome(db, requestId, outcome, now + disputeWindowSeconds);
  logEvent('outcome.posted', { protectionId: requestId, triggered: stored.triggered, evidenceRef: stored.dataSha256 });
  return { ok: true, outcome: stored, sourceUrl: r.sourceUrl };
}

/** The dispute window that applies to a stored outcome: the one fixed at posting, else the current setting. */
export function windowOf(outcome: OutcomeRecord, fallbackSeconds: number): number {
  return outcome.disputeWindowEndsAt === undefined ? fallbackSeconds : outcome.disputeWindowEndsAt - outcome.postedAt;
}

/**
 * The outcome settlement acts on (E4-S4): the posted one, or its opposite once the arbiter upheld a
 * challenge. Undefined while any challenge is still open, so nothing moves until the arbiter decides.
 */
export function effectiveOutcome(outcome: OutcomeRecord | undefined, disputes: DisputeRecord[]): OutcomeRecord | undefined {
  if (!outcome || disputes.some((d) => d.status === 'open')) return undefined;
  return disputes.some((d) => d.status === 'upheld') ? { ...outcome, triggered: !outcome.triggered } : outcome;
}

export type ShareSettlement = {
  bidId: bigint;
  backer: string;
  amount: bigint;
  escrowId?: string;
  result: 'waiting' | 'released_to_backer' | 'queued_for_arbiter' | 'awaiting_arbiter' | 'already_settled' | 'error';
  reason?: string;
  txHash?: string;
};

export type SettlementReport = { requestId: bigint; shares: ShareSettlement[]; protectionStatus?: string };

/**
 * Settlement step (E1-S5), safe to run repeatedly. For each accepted share, `settleShare` decides; only a
 * 'final' decision acts: not triggered → the resolver releases the escrow to its backer; triggered → the
 * resolver opens a dispute carrying the evidence hash and queues an arbiter payout to the buyer (D22).
 */
export async function settleProtection(
  db: Db,
  escrow: EscrowPort,
  requestId: bigint,
  now: number,
  fallbackWindowSeconds: number,
  opts: { access?: AccessRules } = {},
): Promise<SettlementReport> {
  const request = await getRequest(db, requestId);
  const protection = request && (await getProtection(db, requestId));
  if (!request || !protection) throw new Error(`protection ${requestId} not found`);
  const disputes = await listDisputes(db, requestId);
  const report: SettlementReport = { requestId, shares: [] };
  if (disputes.some((d) => d.status === 'open')) {
    // A challenge is open (E4-S4): settlement waits for the arbiter's decision.
    for (const share of protection.shares) {
      report.shares.push({ bidId: share.bidId, backer: share.backer, amount: share.amount, result: 'waiting', reason: 'challenged' });
    }
    report.protectionStatus = protection.status;
    return report;
  }
  const outcome = effectiveOutcome(protection.outcome, disputes);
  const window = outcome ? windowOf(outcome, fallbackWindowSeconds) : fallbackWindowSeconds;
  const actions = await listArbiterActions(db, { requestId });
  // E9-S2: a payout above KYC_THRESHOLD waits while the buyer's attestation is missing or expired (off by default).
  const payoutTotal = protection.shares.reduce((sum, s) => sum + s.amount, 0n);
  const attestationWait = payoutWaitReason(
    opts.access ?? accessConfig(),
    { wallet: request.buyer, amount: payoutTotal, attestation: request.exposure.attestation, now },
    verifyStellarSignature,
  );

  for (const share of protection.shares) {
    const row: ShareSettlement = { bidId: share.bidId, backer: share.backer, amount: share.amount, result: 'waiting' };
    report.shares.push(row);
    try {
      const decision = settleShare({ backer: share.backer, buyer: request.buyer, amount: share.amount, termEnd: request.termEnd }, outcome, now, window);
      const esc = await getEscrowByBid(db, share.bidId);
      if (esc) row.escrowId = esc.contractId;
      if (decision.state === 'waiting') {
        row.reason = decision.reason;
        continue;
      }
      if (decision.triggered && attestationWait) {
        row.reason = attestationWait;
        logShare('settlement.waiting', requestId, row);
        continue;
      }
      if (!esc) throw new Error('no escrow recorded for this share');
      if (esc.status === 'released_to_backer' || esc.status === 'paid_to_buyer' || esc.status === 'resolved') {
        row.result = 'already_settled';
        continue;
      }
      const evidence = outcome!.dataSha256;
      let state = await escrow.get(esc.contractId);
      if (state.receiver !== share.backer) throw new Error(`escrow receiver ${state.receiver} is not the share's backer`);

      if (!decision.triggered) {
        if (state.status !== 'funded') throw new Error(`escrow is ${state.status}, expected funded`);
        row.txHash = await escrow.releaseToReceiver(esc.contractId, evidence);
        await updateEscrow(db, esc.contractId, { status: 'released_to_backer', funded: 0n, evidenceRef: evidence });
        row.result = 'released_to_backer';
        logShare('settlement.released_to_backer', requestId, row);
        continue;
      }

      if (state.status === 'funded') {
        row.txHash = await escrow.openDispute(esc.contractId, evidence);
        await updateEscrow(db, esc.contractId, { status: 'disputed', evidenceRef: evidence });
        logShare('settlement.dispute_opened', requestId, row, evidence);
        state = await escrow.get(esc.contractId);
      }
      if (state.status !== 'disputed') throw new Error(`escrow is ${state.status}, expected disputed`);
      if (actions.some((a) => a.escrowId === esc.contractId && a.status !== 'cancelled')) {
        row.result = 'awaiting_arbiter';
        continue;
      }
      // A partially filled bid keeps its whole escrow until settlement (#14): the buyer gets the accepted
      // share and the unused capacity goes back to the backer in the same resolution, which must empty it.
      const distributions: Distribution[] = [{ to: decision.transfer.to, amount: decision.transfer.amount }];
      if (state.funded > decision.transfer.amount) distributions.push({ to: share.backer, amount: state.funded - decision.transfer.amount });
      assertDistributions(distributions, state.funded, allowedRecipients(esc, protection.shares.map((s) => s.backer)));
      await createArbiterAction(db, { purpose: 'payout', requestId, escrowId: esc.contractId, distributions, evidenceRef: evidence });
      row.result = 'queued_for_arbiter';
      logShare('settlement.queued_for_arbiter', requestId, row, evidence);
    } catch (e) {
      row.result = 'error';
      row.reason = (e as Error).message;
      logShare('settlement.error', requestId, row);
    }
  }
  const status = await refreshProtectionStatus(db, requestId);
  if (status) report.protectionStatus = status;
  return report;
}

function logShare(step: Step, requestId: bigint, row: ShareSettlement, evidenceRef?: string): void {
  logEvent(step, {
    protectionId: requestId,
    txHash: row.txHash,
    bidId: row.bidId,
    escrowId: row.escrowId,
    amount: row.amount,
    status: row.result,
    evidenceRef,
    reason: row.reason,
  });
}

/**
 * Who may receive money from an escrow (SPEC §13): a bid escrow pays only its buyer or its backer; a deposit
 * escrow pays the buyer, the platform address or an accepted backer. Trustless Work does not check this.
 */
export function allowedRecipients(esc: EscrowRecord, acceptedBackers: string[]): string[] {
  return esc.kind === 'bid' ? [esc.buyer, esc.funder] : [esc.buyer, esc.platform, ...acceptedBackers];
}

/** The escrow row status after an arbiter resolution with these distributions. */
export function statusAfterResolution(esc: EscrowRecord, distributions: Distribution[]): EscrowStatus {
  // A bid escrow that pays its buyer is a payout, even when the unused capacity of a partial fill goes back to the backer.
  if (esc.kind === 'bid' && distributions.some((d) => d.to === esc.buyer)) return 'paid_to_buyer';
  if (distributions.every((d) => d.to === esc.funder) && esc.kind === 'bid') return 'released_to_backer';
  return 'resolved';
}

/**
 * Marks the protection `triggered` once every share escrow reached the buyer, or `expired` once every share
 * escrow went back to its backer. Returns the new status, if it changed.
 */
export async function refreshProtectionStatus(db: Db, requestId: bigint): Promise<string | undefined> {
  const protection = await getProtection(db, requestId);
  const outcome = effectiveOutcome(await getOutcome(db, requestId), await listDisputes(db, requestId));
  if (!protection || !outcome || protection.status !== 'active' || protection.shares.length === 0) return undefined;
  const escrows = await listEscrows(db, requestId);
  const shareEscrows = protection.shares.map((s) => escrows.find((e) => e.kind === 'bid' && e.bidId === s.bidId));
  const want: EscrowStatus = outcome.triggered ? 'paid_to_buyer' : 'released_to_backer';
  if (!shareEscrows.every((e) => e?.status === want)) return undefined;
  const next = outcome.triggered ? 'triggered' : 'expired';
  await updateProtectionStatus(db, requestId, next);
  logEvent('protection.status', { protectionId: requestId, status: next, triggered: outcome.triggered });
  return next;
}
