// The protection page's result at a glance (CW-05): what the source observed, whether the trigger was met, and
// what remains to settle. Every figure comes from the outcome record and the request terms, formatted with the
// template's measured-value formatting (integers only). "Transfer confirmed" only with the arbiter's tx hash (E10-S3).
import { WILDFIRE_DEFAULTS } from '@parasol/core';
import type { ArbiterActionRecord, DisputeRecord, EscrowRecord, OutcomeRecord } from '@parasol/db';
import { formatMeasured } from './request-templates';

export type OutcomeSummary = {
  headline: 'Trigger met' | 'Trigger not met';
  /** What the source recorded, in one sentence. */
  observed: string | null;
  /** The trigger the result was measured against, in one sentence. */
  threshold: string | null;
};

type Terms = { templateId: string; params: Record<string, number>; threshold?: number };

export function outcomeSummary(terms: Terms, outcome: Pick<OutcomeRecord, 'triggered' | 'observedValue'>, fireName?: string | null): OutcomeSummary {
  const { templateId, params, threshold } = terms;
  const met = outcome.triggered;
  const v = outcome.observedValue;
  const headline = met ? 'Trigger met' : 'Trigger not met';
  if (templateId === 'rain.rolling_max') {
    const h = params.windowHours;
    const observed =
      v === undefined ? null : met ? `Recorded rainfall: ${formatMeasured(templateId, v)} in ${h} hours.` : `Highest recorded rainfall: ${formatMeasured(templateId, v)} in any ${h} hours.`;
    return { headline, observed, threshold: threshold === undefined ? null : `Trigger threshold: ${formatMeasured(templateId, threshold)}.` };
  }
  if (templateId === 'quake.magnitude_radius') {
    const km = params.radiusKm;
    const observed =
      v !== undefined
        ? `${met ? 'Recorded earthquake' : 'Strongest recorded earthquake'}: ${formatMeasured(templateId, v)} within ${km} km.`
        : met
          ? null
          : `No earthquake at or above the threshold was recorded within ${km} km.`;
    return { headline, observed, threshold: threshold === undefined ? null : `Trigger threshold: ${formatMeasured(templateId, threshold)} within ${km} km.` };
  }
  if (templateId === 'wildfire.perimeter') {
    const r = params.radiusM ?? WILDFIRE_DEFAULTS.radiusM;
    const acres = params.minAcres ?? WILDFIRE_DEFAULTS.minAcres;
    const observed = met
      ? `Fire perimeter: ${fireName ? `the ${fireName} fire perimeter` : 'an official fire perimeter'} reached within ${r} m of the protected point.`
      : `Fire perimeter: no qualifying fire perimeter reached within ${r} m of the protected point.`;
    return { headline, observed, threshold: `Trigger: a fire of at least ${acres} acres whose perimeter reaches within ${r} m.` };
  }
  return { headline, observed: v === undefined ? null : `Recorded value: ${formatMeasured(templateId, v)}.`, threshold: null };
}

export type SettlementStep =
  | { kind: 'challenged'; title: string; text: string }
  | { kind: 'dispute_window' | 'awaiting_settlement' | 'returned'; title: string; text: string }
  | { kind: 'awaiting_arbiter'; title: string; text: string; signed: number; total: number }
  | { kind: 'confirmed'; title: string; text: string; txHashes: string[] };

/** What remains to settle, from the real state of disputes, arbiter actions and escrows. */
export function settlementStep(input: {
  outcome: Pick<OutcomeRecord, 'triggered'>;
  disputes: readonly Pick<DisputeRecord, 'status'>[];
  actions: readonly ArbiterActionRecord[];
  escrows: readonly (EscrowRecord | undefined)[];
  windowOpen: boolean;
}): SettlementStep {
  const { outcome, disputes, actions, escrows, windowOpen } = input;
  if (disputes.some((d) => d.status === 'open')) {
    return { kind: 'challenged', title: 'Challenged', text: "Settlement waits for the arbiter's decision on the challenge." };
  }
  const payouts = actions.filter((a) => a.purpose !== 'deposit_split' && a.status !== 'cancelled');
  const signed = payouts.filter((a) => a.status === 'submitted' && a.txHash);
  if (payouts.length > 0 && signed.length === payouts.length) {
    return { kind: 'confirmed', title: 'Transfer confirmed', text: 'The arbiter signed the testnet payout.', txHashes: signed.map((a) => a.txHash!) };
  }
  if (payouts.length > 0) {
    return {
      kind: 'awaiting_arbiter',
      title: 'Awaiting arbiter signature',
      text: `${signed.length} of ${payouts.length} testnet ${payouts.length === 1 ? 'transfer' : 'transfers'} signed. Nothing is confirmed until each one is.`,
      signed: signed.length,
      total: payouts.length,
    };
  }
  const bids = escrows.filter((e): e is EscrowRecord => e !== undefined);
  if (bids.length > 0 && bids.every((e) => e.status === 'released_to_backer')) {
    return { kind: 'returned', title: 'Returned to backers', text: 'No payout is due. The escrows went back to the backers.' };
  }
  const after = outcome.triggered ? 'the arbiter signs the testnet payout to the buyer' : 'the escrows return to the backers';
  return windowOpen
    ? { kind: 'dispute_window', title: 'Dispute window open', text: `Once it closes, ${after}.` }
    : { kind: 'awaiting_settlement', title: 'Settlement next', text: `The dispute window has closed. Next, ${after}.` };
}
