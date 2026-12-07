// Structured settlement events (E9-T2): one JSON line per state change, so a resolver can trace any protection
// from request to payout. Only allow-listed fields are written: ids, steps, amounts, statuses and tx hashes.
// No wallet addresses, names, coordinates or attestation contents (no personal data).

export type Step =
  | 'request.created'
  | 'deposit.funded'
  | 'bid.placed'
  | 'bid.funded'
  | 'auction.cleared'
  | 'auction.unfilled'
  | 'outcome.posted'
  | 'settlement.released_to_backer'
  | 'settlement.dispute_opened'
  | 'settlement.queued_for_arbiter'
  | 'settlement.waiting'
  | 'settlement.error'
  | 'arbiter.resolved'
  | 'protection.status'
  | 'demo.bids'
  | 'demo.backer_scenario';

export type EventFields = {
  protectionId: bigint | string;
  txHash?: string | null | undefined;
  bidId?: bigint | string | undefined;
  escrowId?: string | undefined;
  actionId?: bigint | string | undefined;
  amount?: bigint | undefined;
  status?: string | undefined;
  triggered?: boolean | undefined;
  evidenceRef?: string | undefined;
  attestationHash?: string | undefined;
  reason?: string | undefined;
  replay?: boolean | undefined;
};

export type LogLine = { ts: string; level: 'info' | 'warn'; event: 'parasol.settlement'; step: Step; protectionId: string; txHash: string | null } & Record<
  string,
  string | boolean | null
>;

type Sink = (line: string) => void;

const ALLOWED: readonly (keyof EventFields)[] = [
  'bidId',
  'escrowId',
  'actionId',
  'amount',
  'status',
  'triggered',
  'evidenceRef',
  'attestationHash',
  'reason',
  'replay',
];

// Free-text reasons may quote addresses (e.g. "escrow receiver G… is not …"); mask them.
const redact = (s: string) => s.replace(/\bG[A-Z2-7]{55}\b/g, 'G…').slice(0, 300);

let sink: Sink | undefined;

/** Routes log lines to `fn` (tests), or back to the default when undefined. */
export function setLogSink(fn: Sink | undefined): void {
  sink = fn;
}

function defaultSink(line: string): void {
  // Quiet under the test runner unless asked for; on by default everywhere else.
  if (process.env.NODE_ENV === 'test' && process.env.PARASOL_LOG !== 'on') return;
  if (process.env.PARASOL_LOG === 'off') return;
  console.log(line);
}

/** Builds the JSON line for one state change (exported for tests). Money is a decimal string (SPEC §1). */
export function formatEvent(step: Step, fields: EventFields, now: Date = new Date()): LogLine {
  const line: LogLine = {
    ts: now.toISOString(),
    level: step === 'settlement.error' || step === 'settlement.waiting' ? 'warn' : 'info',
    event: 'parasol.settlement',
    step,
    protectionId: fields.protectionId.toString(),
    txHash: fields.txHash ?? null,
  };
  for (const k of ALLOWED) {
    const v = fields[k];
    if (v === undefined) continue;
    (line as Record<string, string | boolean | null>)[k] = typeof v === 'bigint' ? v.toString() : typeof v === 'string' && k === 'reason' ? redact(v) : v;
  }
  return line;
}

/** Emits one JSON log line. Never throws: logging must not break a settlement. */
export function logEvent(step: Step, fields: EventFields): void {
  try {
    (sink ?? defaultSink)(JSON.stringify(formatEvent(step, fields)));
  } catch {
    // ignore
  }
}
