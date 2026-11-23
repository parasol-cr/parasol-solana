// CW-05: the result at a glance — what the source recorded, whether the trigger was met, and what remains to settle.
// The pending (awaiting arbiter) and confirmed (transaction link) paths are rendered independently.
import type { ArbiterActionRecord, EscrowRecord, OutcomeRecord } from '@parasol/db';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProtectionView } from '../app/protections/[id]/ProtectionView';
import { outcomeSummary, settlementStep } from '../lib/outcome-summary';
import type { ProtectionView as View } from '../lib/protection-view';

const HASH = 'ab'.repeat(32); // a 64-hex transaction hash shape, so the explorer link renders
const outcome: OutcomeRecord = {
  triggered: true,
  observedValue: 4624,
  windowStartUtc: '2024-11-09T19:00:00.000Z',
  windowEndUtc: '2024-11-12T19:00:00.000Z',
  evidenceRef: 'https://example.org/era5',
  dataVersion: 'ERA5',
  dataSha256: 'cd'.repeat(32),
  retrievedAtUtc: '2026-11-21T00:00:00.000Z',
  postedAt: 1_000,
  disputeWindowEndsAt: 2_000,
};
const escrow = (id: string, status: EscrowRecord['status'] = 'disputed'): EscrowRecord =>
  ({ contractId: id, kind: 'bid', requestId: 1n, bidId: 1n, funder: 'B1', buyer: 'BUYER', resolver: 'r', platform: 'p', amount: 60n, funded: 60n, status }) as EscrowRecord;
const action = (over: Partial<ArbiterActionRecord>): ArbiterActionRecord =>
  ({ id: 1n, requestId: 1n, escrowId: 'E1', purpose: 'payout', distributions: [], status: 'pending', createdAt: 1, ...over }) as ArbiterActionRecord;

function view(actions: ArbiterActionRecord[], o: OutcomeRecord = outcome, templateId = 'rain.rolling_max'): View {
  const rain = templateId === 'rain.rolling_max';
  return {
    request: {
      id: 1n, buyer: 'BUYER', templateId, templateVersion: 1, latMicro: 9_660_000, lonMicro: -84_020_000,
      params: rain ? { windowHours: 72 } : {}, threshold: rain ? 4000 : undefined, limit: 100n, minFill: 0n, maxRateBps: 1000,
      termStart: 0, termEnd: 500, auctionEnd: 0, depositEscrowId: null, exposure: { kind: 'farm', declaredValue: 500n }, status: 'cleared', replay: false,
    } as View['request'],
    protection: { requestId: 1n, filledLimit: 100n, clearingRateBps: 400, price: 4n, shares: [], status: 'triggered', outcome: o } as View['protection'],
    shares: [{ bidId: 1n, backer: 'B1', amount: 60n, escrow: escrow('E1'), payouts: [] }],
    disputeWindowEndsAt: 2_000,
    arbiterActions: actions,
    disputes: [],
  };
}

describe('outcome summary', () => {
  it('rain: recorded value and threshold from the records, met and not met', () => {
    const terms = { templateId: 'rain.rolling_max', params: { windowHours: 72 }, threshold: 4000 };
    expect(outcomeSummary(terms, outcome)).toEqual({
      headline: 'Trigger met',
      observed: 'Recorded rainfall: 462.4 mm in 72 hours.',
      threshold: 'Trigger threshold: 400.0 mm.',
    });
    expect(outcomeSummary(terms, { triggered: false, observedValue: 1234 })).toEqual({
      headline: 'Trigger not met',
      observed: 'Highest recorded rainfall: 123.4 mm in any 72 hours.',
      threshold: 'Trigger threshold: 400.0 mm.',
    });
  });

  it('wildfire: a perimeter result, with no measured value', () => {
    const terms = { templateId: 'wildfire.perimeter', params: {} };
    expect(outcomeSummary(terms, { triggered: true }, 'Palisades').observed).toBe('Fire perimeter: the Palisades fire perimeter reached within 100 m of the protected point.');
    expect(outcomeSummary(terms, { triggered: false }).observed).toBe('Fire perimeter: no qualifying fire perimeter reached within 100 m of the protected point.');
    expect(outcomeSummary(terms, { triggered: false }).headline).toBe('Trigger not met');
  });
});

describe('settlement step', () => {
  const base = { outcome, disputes: [], escrows: [escrow('E1')], windowOpen: false };
  it('follows the real state', () => {
    expect(settlementStep({ ...base, actions: [], windowOpen: true }).kind).toBe('dispute_window');
    expect(settlementStep({ ...base, actions: [] }).kind).toBe('awaiting_settlement');
    expect(settlementStep({ ...base, actions: [action({ purpose: 'deposit_split', status: 'submitted', txHash: HASH })] }).kind).toBe('awaiting_settlement');
    expect(settlementStep({ ...base, actions: [action({ status: 'submitted', txHash: HASH }), action({ escrowId: 'E2' })] })).toMatchObject({ kind: 'awaiting_arbiter', signed: 1, total: 2 });
    expect(settlementStep({ ...base, actions: [action({ status: 'submitted' })] }).kind).toBe('awaiting_arbiter'); // no hash, no confirmation
    expect(settlementStep({ ...base, actions: [action({ status: 'submitted', txHash: HASH })] })).toMatchObject({ kind: 'confirmed', txHashes: [HASH] });
    expect(settlementStep({ ...base, disputes: [{ status: 'open' }], actions: [] }).kind).toBe('challenged');
    expect(settlementStep({ ...base, outcome: { triggered: false }, escrows: [escrow('E1', 'released_to_backer')], actions: [] }).kind).toBe('returned');
  });
});

describe('protection page result block', () => {
  it('pending: awaiting the arbiter, no confirmed transfer', () => {
    const html = renderToStaticMarkup(createElement(ProtectionView, { view: view([action({})]), now: 3_000 }));
    expect(html).toContain('Trigger met');
    expect(html).toContain('Recorded rainfall: 462.4 mm in 72 hours. Trigger threshold: 400.0 mm.');
    expect(html).toContain('Awaiting arbiter signature');
    expect(html).toContain('0 of 1 testnet transfer signed.');
    expect(html).not.toContain('View confirmed Stellar transaction');
    expect(html).not.toContain('Transfer confirmed');
  });

  it('confirmed: links the arbiter-signed Stellar transaction', () => {
    const html = renderToStaticMarkup(createElement(ProtectionView, { view: view([action({ status: 'submitted', txHash: HASH })]), now: 3_000 }));
    expect(html).toContain('Transfer confirmed');
    expect(html).toContain('View confirmed Stellar transaction');
    expect(html).toContain(`https://stellar.expert/explorer/testnet/tx/${HASH}`);
    expect(html).not.toContain('Awaiting arbiter signature');
  });

  it('wildfire not met renders without a measured value', () => {
    const html = renderToStaticMarkup(
      createElement(ProtectionView, { view: view([], { ...outcome, triggered: false, observedValue: undefined }, 'wildfire.perimeter'), now: 3_000 }),
    );
    expect(html).toContain('Trigger not met');
    expect(html).toContain('no qualifying fire perimeter reached within 100 m');
    expect(html).toContain('the escrows return to the backers');
  });
});
