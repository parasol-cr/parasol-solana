// Reconcile chain movements with the core (E5-S1, PRD §3 guardrails, SPEC §7, D23). Pure functions: the
// caller loads what the core says (clearing, outcome, escrows) and the token transfers seen on chain; this
// decides, per escrow, what should have moved by the rules (`depositSplit` / `distributePrice` at clearing,
// `settleShare` at settlement) and compares it with what did move, net of the Trustless Work fee (D23).
import type { Share } from './auction';
import type { Distribution } from './escrow';
import { depositSplit } from './recompute';
import { DISPUTE_WINDOW_SECONDS, settleShare, type Outcome } from './settlement';

/** Trustless Work's fee on every release and on every recipient of a resolution (D23, E0-S1): 0.30 %. */
export const TW_FEE_BPS = 30n;
/** Parasol amounts have 6 decimals (SPEC §1); Stellar token amounts have 7. */
export const STROOPS_PER_UNIT = 10n;

/** One token transfer seen on chain, in stroops (7 decimals). */
export type ChainTransfer = { txHash: string; opId: string; from: string; to: string; amount: bigint; at: string };

export type ReconcileEscrow = {
  contractId: string;
  kind: 'bid' | 'deposit';
  bidId?: bigint;
  funder: string;
  amount: bigint; // what the core says must be locked (bid capacity or buyer deposit), 6 decimals
  status: string; // the core's escrow status
  evidenceRef?: string;
};

export type ReconcileCase = {
  requestId: bigint;
  buyer: string;
  termEnd: number;
  escrows: ReconcileEscrow[];
  clearing?: { status: 'cleared' | 'unfilled'; shares: Share[]; price: bigint; deposit: bigint; feeBps: number; platform: string };
  outcome?: Outcome & { disputeWindowEndsAt?: number };
  /** Challenges (E4-S4); an open one means nothing may move, an upheld one flips the outcome. */
  disputes?: { status: 'open' | 'dismissed' | 'upheld' }[];
  /** Fallback dispute window when the outcome has no fixed end. */
  disputeWindowSeconds?: number;
};

export type EscrowVerdict = 'ok' | 'held' | 'pending' | 'mismatch';

export type EscrowReport = {
  contractId: string;
  kind: 'bid' | 'deposit';
  label: string;
  verdict: EscrowVerdict;
  issues: string[];
  /** Gross amounts the rules route out of this escrow (6 decimals); empty while it must stay locked. */
  expectedOut: Distribution[];
  /** Net amounts each recipient should receive on chain, plus `fees`, in stroops. */
  expectedNet: Record<string, bigint>;
  actualIn: bigint;
  actualOut: Record<string, bigint>;
  txs: string[];
};

export type CaseReport = { requestId: bigint; escrows: EscrowReport[]; mismatches: number };

/** The fee Trustless Work keeps from a gross amount, in stroops (rounded down). */
export function twFee(grossStroops: bigint): bigint {
  return (grossStroops * TW_FEE_BPS) / 10_000n;
}

/** "59.8200000" → 598_200_000n stroops. */
export function parseStroops(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount.trim());
  if (!m) throw new Error(`not a token amount: ${amount}`);
  return BigInt(m[1]!) * 10_000_000n + BigInt((m[2] ?? '').padEnd(7, '0'));
}

/** 598_200_000n → "59.82". */
export function formatStroops(s: bigint): string {
  const neg = s < 0n;
  const a = neg ? -s : s;
  const frac = (a % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${a / 10_000_000n}${frac ? `.${frac}` : ''}`;
}

type HorizonBalanceChange = { asset_type?: string; asset_code?: string; asset_issuer?: string; type?: string; from?: string; to?: string; amount?: string };
export type HorizonOperation = { id: string; transaction_hash: string; created_at: string; transaction_successful?: boolean; asset_balance_changes?: HorizonBalanceChange[] };

/**
 * Token transfers that touch the given contracts, from Horizon operation records
 * (`invoke_host_function` ops carry `asset_balance_changes`). Deduplicated, so overlapping account
 * histories can be merged.
 */
export function transfersFromHorizon(ops: HorizonOperation[], contracts: ReadonlySet<string>, asset: { code: string; issuer: string }): ChainTransfer[] {
  const seen = new Set<string>();
  const out: ChainTransfer[] = [];
  for (const op of ops) {
    if (op.transaction_successful === false) continue;
    (op.asset_balance_changes ?? []).forEach((c, i) => {
      if (c.type !== 'transfer' || c.asset_code !== asset.code || c.asset_issuer !== asset.issuer || !c.from || !c.to || !c.amount) return;
      if (!contracts.has(c.from) && !contracts.has(c.to)) return;
      const key = `${op.id}:${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ txHash: op.transaction_hash, opId: op.id, from: c.from, to: c.to, amount: parseStroops(c.amount), at: op.created_at });
    });
  }
  return out.sort((a, b) => (a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0));
}

/** The outcome the money follows: none while a challenge is open; flipped once one was upheld (E4-S4). */
function effective(c: ReconcileCase): Outcome | undefined {
  const d = c.disputes ?? [];
  if (!c.outcome || d.some((x) => x.status === 'open')) return undefined;
  return d.some((x) => x.status === 'upheld') ? { ...c.outcome, triggered: !c.outcome.triggered } : c.outcome;
}

type Expectation = { out: Distribution[]; final: boolean; why: string; payout: boolean };

/** What the rules route out of one escrow, given the core's clearing and outcome. */
export function expectedOutflows(c: ReconcileCase, e: ReconcileEscrow): Expectation {
  const cl = c.clearing;
  if (e.kind === 'deposit') {
    if (!cl) return { out: [], final: false, why: 'auction not cleared', payout: false };
    if (cl.status === 'unfilled') return { out: [{ to: c.buyer, amount: e.amount }], final: true, why: 'unfilled: deposit back to the buyer', payout: false };
    const split = depositSplit(cl.price, cl.deposit, cl.shares, cl.feeBps, cl.platform, c.buyer);
    return { out: split, final: true, why: 'cleared: deposit split (D21)', payout: false };
  }
  if (!cl) return { out: [], final: false, why: 'auction not cleared', payout: false };
  const share = cl.shares.find((s) => s.bidId === e.bidId);
  if (cl.status === 'unfilled' || !share) {
    return { out: [{ to: e.funder, amount: e.amount }], final: true, why: cl.status === 'unfilled' ? 'unfilled: back to the backer' : 'not accepted: back to the backer', payout: false };
  }
  const outcome = effective(c);
  const window = c.outcome?.disputeWindowEndsAt !== undefined ? c.outcome.disputeWindowEndsAt - c.outcome.postedAt : (c.disputeWindowSeconds ?? DISPUTE_WINDOW_SECONDS);
  // The earliest moment settlement could act: when the dispute window of the posted outcome closes.
  const at = outcome ? outcome.postedAt + window : 0;
  const d = settleShare({ backer: e.funder, buyer: c.buyer, amount: share.amount, termEnd: c.termEnd }, outcome, at, window);
  if (d.state === 'waiting') {
    const why = c.outcome && !outcome ? 'challenged: waiting for the arbiter' : d.reason;
    return { out: [], final: false, why, payout: false };
  }
  // Not triggered: the resolver releases the whole escrow to its backer.
  if (!d.triggered) return { out: [{ to: e.funder, amount: e.amount }], final: true, why: 'not triggered: back to the backer', payout: false };
  // Triggered: the arbiter pays the share to the buyer; a partial fill (#14) returns the unused capacity in the same resolution.
  const out: Distribution[] = [{ to: d.transfer.to, amount: d.transfer.amount }];
  if (e.amount > share.amount) out.push({ to: e.funder, amount: e.amount - share.amount });
  return { out, final: true, why: 'triggered: payout to the buyer', payout: true };
}

/**
 * Net stroops each recipient should receive for these gross distributions (in the order they were
 * submitted), and the total fee. Trustless Work's rounding, as observed on testnet (deposit split
 * 95469682…, 21 Nov 2026): the total fee is 0.30 % of the whole amount rounded down; every recipient but
 * the last pays its 0.30 % rounded up, and the last one receives what is left.
 */
export function expectedNet(out: Distribution[]): Record<string, bigint> {
  const net: Record<string, bigint> = {};
  const grossTotal = out.reduce((a, d) => a + d.amount * STROOPS_PER_UNIT, 0n);
  const fees = twFee(grossTotal);
  let paid = 0n;
  out.forEach((d, i) => {
    const gross = d.amount * STROOPS_PER_UNIT;
    const amount = i === out.length - 1 ? grossTotal - fees - paid : gross - (gross * TW_FEE_BPS + 9_999n) / 10_000n;
    paid += amount;
    net[d.to] = (net[d.to] ?? 0n) + amount;
  });
  if (fees > 0n) net.fees = fees;
  return net;
}

const sameMap = (a: Record<string, bigint>, b: Record<string, bigint>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] ?? 0n) !== (b[k] ?? 0n)) return false;
  return true;
};

/** Compares every escrow of one protection request with the chain. */
export function reconcileCase(c: ReconcileCase, transfers: ChainTransfer[]): CaseReport {
  const reports: EscrowReport[] = [];
  for (const e of c.escrows) {
    const label = e.kind === 'deposit' ? 'deposit' : `bid ${e.bidId}`;
    const ins = transfers.filter((t) => t.to === e.contractId);
    const outs = transfers.filter((t) => t.from === e.contractId);
    const actualIn = ins.reduce((a, t) => a + t.amount, 0n);
    const exp = expectedOutflows(c, e);
    const expNet = expectedNet(exp.out);
    const parties = new Set(Object.keys(expNet).filter((k) => k !== 'fees'));
    const actualOut: Record<string, bigint> = {};
    for (const t of outs) {
      // Anyone the rules do not pay is counted as the fee recipient; a wrong amount there shows as a fee mismatch.
      const k = parties.has(t.to) ? t.to : 'fees';
      actualOut[k] = (actualOut[k] ?? 0n) + t.amount;
    }
    const issues: string[] = [];
    let verdict: EscrowVerdict;
    const neverFunded = actualIn === 0n && outs.length === 0;
    if (neverFunded) {
      verdict = e.status === 'created' ? 'ok' : 'mismatch';
      if (verdict === 'mismatch') issues.push(`core says ${e.status} but nothing was ever funded on chain`);
    } else {
      if (actualIn !== e.amount * STROOPS_PER_UNIT) issues.push(`funded ${formatStroops(actualIn)} on chain, core says ${formatStroops(e.amount * STROOPS_PER_UNIT)}`);
      if (outs.length === 0) {
        verdict = exp.final ? 'pending' : 'held';
      } else if (!exp.final) {
        issues.push(`money moved but the rules say it must stay locked (${exp.why})`);
        verdict = 'mismatch';
      } else {
        if (!sameMap(expNet, actualOut)) issues.push('outflows differ from what the rules owe (net of the 0.30 % fee)');
        if (exp.payout && (!c.outcome || e.evidenceRef !== c.outcome.dataSha256)) issues.push('payout to the buyer without the outcome evidence hash on the escrow');
        verdict = issues.length ? 'mismatch' : 'ok';
      }
      if (issues.length) verdict = 'mismatch';
    }
    reports.push({
      contractId: e.contractId,
      kind: e.kind,
      label,
      verdict,
      issues: verdict === 'pending' ? [`${exp.why}; not executed on chain yet`] : verdict === 'held' ? [exp.why] : issues,
      expectedOut: exp.out,
      expectedNet: expNet,
      actualIn,
      actualOut,
      txs: [...new Set([...ins, ...outs].map((t) => t.txHash))],
    });
  }
  return { requestId: c.requestId, escrows: reports, mismatches: reports.filter((r) => r.verdict === 'mismatch').length };
}

/** Plain-text report lines for one request. */
export function formatCase(r: CaseReport, name = `request ${r.requestId}`): string[] {
  const lines = [`${name}: ${r.mismatches === 0 ? 'CLEAN' : `${r.mismatches} MISMATCH`}`];
  const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
  for (const e of r.escrows) {
    lines.push(`  ${e.verdict.toUpperCase().padEnd(8)} ${e.label.padEnd(8)} ${e.contractId}  in ${formatStroops(e.actualIn)}`);
    const keys = [...new Set([...Object.keys(e.expectedNet), ...Object.keys(e.actualOut)])];
    for (const k of keys) {
      const want = e.expectedNet[k] ?? 0n;
      const got = e.actualOut[k] ?? 0n;
      if (e.verdict === 'held' || e.verdict === 'pending') continue;
      lines.push(`           → ${short(k).padEnd(10)} owed ${formatStroops(want).padStart(12)}  on chain ${formatStroops(got).padStart(12)}${want === got ? '' : '  ✗'}`);
    }
    for (const i of e.issues) lines.push(`           ${e.verdict === 'mismatch' ? '✗' : '·'} ${i}`);
  }
  return lines;
}
