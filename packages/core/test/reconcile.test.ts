// E5-S1: every on-chain movement checked against the rules, net of the Trustless Work fee (D23).
// Fixtures are the Palisades replay as recorded on testnet on 21 Nov 2026 (request 34, docs/DEMO.md).
import { describe, expect, it } from 'vitest';
import {
  expectedNet,
  formatCase,
  parseStroops,
  reconcileCase,
  transfersFromHorizon,
  type ChainTransfer,
  type ReconcileCase,
} from '../src/reconcile';

const U = 1_000_000n;
const BUYER = 'GBUYER';
const PLATFORM = 'GPLATFORM';
const B1 = 'GBACKER1';
const B2 = 'GBACKER2';
const FEE = 'GTWFEE';
const SHA = 'cc5525aae47c8f4f40257b8469ca9dec872643be8b3eec8f4c5a172f13490082';
const t = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function palisades(): ReconcileCase {
  return {
    requestId: 34n,
    buyer: BUYER,
    termEnd: t('2025-06-30T00:00:00Z'),
    escrows: [
      { contractId: 'CDEP', kind: 'deposit', funder: BUYER, amount: 9_972_602n, status: 'resolved' },
      { contractId: 'CBID1', kind: 'bid', bidId: 34n, funder: B1, amount: 60n * U, status: 'paid_to_buyer', evidenceRef: SHA },
      { contractId: 'CBID2', kind: 'bid', bidId: 35n, funder: B2, amount: 60n * U, status: 'paid_to_buyer', evidenceRef: SHA },
    ],
    clearing: {
      status: 'cleared',
      price: 3_989_041n,
      deposit: 9_972_602n,
      feeBps: 500,
      platform: PLATFORM,
      shares: [
        { backer: B1, bidId: 34n, amount: 60n * U },
        { backer: B2, bidId: 35n, amount: 40n * U }, // partly filled: 40 of 60 (D28)
      ],
    },
    outcome: {
      triggered: true,
      evidenceRef: '2025-CALFD-000738',
      dataVersion: 'WFIGS',
      dataSha256: SHA,
      retrievedAtUtc: '2025-01-20T00:00:00Z',
      postedAt: t('2025-01-20T00:00:00Z'),
      disputeWindowEndsAt: t('2025-01-20T00:02:00Z'),
    },
    disputes: [],
  };
}

let n = 0;
const tx = (from: string, to: string, amount: string, hash = 'h'): ChainTransfer => ({ txHash: hash, opId: String(++n).padStart(6, '0'), from, to, amount: parseStroops(amount), at: '' });

/** The recorded chain movements of request 34, in stroops. */
function palisadesChain(): ChainTransfer[] {
  return [
    tx(BUYER, 'CDEP', '0.9972602', 'fund-dep'),
    tx(B1, 'CBID1', '60', 'fund-1'),
    tx(B2, 'CBID2', '60', 'fund-2'),
    // deposit split 95469682…
    tx('CDEP', FEE, '0.0299178'),
    tx('CDEP', PLATFORM, '0.1988536'),
    tx('CDEP', B1, '2.2669327'),
    tx('CDEP', B2, '1.5112874'),
    tx('CDEP', BUYER, '5.9656105'),
    // payouts 2e86bf50… and 4f0273cb…
    tx('CBID1', FEE, '0.18'),
    tx('CBID1', BUYER, '59.82'),
    tx('CBID2', FEE, '0.18'),
    tx('CBID2', BUYER, '39.88'),
    tx('CBID2', B2, '19.94'),
  ].map((x) => (x.from === BUYER && x.to === 'CDEP' ? { ...x, amount: 99_726_020n } : x));
}

const verdicts = (c: ReconcileCase, chain: ChainTransfer[]) => reconcileCase(c, chain).escrows.map((e) => e.verdict);

describe('reconcileCase', () => {
  it('the recorded Palisades replay is clean: deposit split, payout and partial-fill refund, net of the fee', () => {
    const r = reconcileCase(palisades(), palisadesChain());
    expect(r.mismatches).toBe(0);
    expect(r.escrows.map((e) => e.verdict)).toEqual(['ok', 'ok', 'ok']);
    expect(formatCase(r)[0]).toBe('request 34: CLEAN');
  });

  it('models the Trustless Work fee rounding: total rounded down, others rounded up, the last gets the rest', () => {
    expect(expectedNet([{ to: 'A', amount: 199_452n }, { to: 'B', amount: 5_983_561n }])).toEqual({ A: 1_988_536n, B: 59_656_104n, fees: 185_490n });
    expect(expectedNet([{ to: BUYER, amount: 60n * U }])).toEqual({ [BUYER]: 598_200_000n, fees: 1_800_000n });
  });

  it('flags a wrong amount', () => {
    const chain = palisadesChain().map((x) => (x.from === 'CBID1' && x.to === BUYER ? { ...x, amount: x.amount - 1n } : x));
    const r = reconcileCase(palisades(), chain);
    expect(r.mismatches).toBe(1);
    expect(r.escrows[1]!.issues.join()).toContain('outflows differ');
  });

  it('flags a payout without the evidence hash on the escrow', () => {
    const c = palisades();
    c.escrows[1] = { ...c.escrows[1]!, evidenceRef: undefined as never };
    delete c.escrows[1]!.evidenceRef;
    const r = reconcileCase(c, palisadesChain());
    expect(r.escrows[1]!.verdict).toBe('mismatch');
    expect(r.escrows[1]!.issues.join()).toContain('without the outcome evidence');
  });

  it('flags money that moved on missing data (no outcome)', () => {
    const c = palisades();
    delete c.outcome;
    expect(verdicts(c, palisadesChain())).toEqual(['ok', 'mismatch', 'mismatch']);
    expect(reconcileCase(c, palisadesChain()).escrows[1]!.issues.join()).toContain('must stay locked (no_outcome)');
  });

  it('flags money that moved while a challenge is open', () => {
    const c = { ...palisades(), disputes: [{ status: 'open' as const }] };
    expect(reconcileCase(c, palisadesChain()).escrows[1]!.issues.join()).toContain('challenged');
  });

  it('a locked escrow with no outcome is held, and one owed but not yet executed is pending: neither is a mismatch', () => {
    const fundingOnly = palisadesChain().filter((x) => x.txHash.startsWith('fund') || x.from === 'CDEP');
    const noOutcome = palisades();
    delete noOutcome.outcome;
    expect(verdicts(noOutcome, fundingOnly)).toEqual(['ok', 'held', 'held']);
    expect(verdicts(palisades(), fundingOnly)).toEqual(['ok', 'pending', 'pending']);
  });

  it('an upheld challenge sends the escrows back to the backers', () => {
    const c = { ...palisades(), disputes: [{ status: 'upheld' as const }] };
    c.outcome = { ...c.outcome!, postedAt: t('2025-07-01T00:00:00Z'), disputeWindowEndsAt: t('2025-07-01T00:02:00Z') };
    const chain = palisadesChain()
      .filter((x) => !x.from.startsWith('CBID'))
      .concat([tx('CBID1', FEE, '0.18'), tx('CBID1', B1, '59.82'), tx('CBID2', FEE, '0.18'), tx('CBID2', B2, '59.82')]);
    expect(verdicts(c, chain)).toEqual(['ok', 'ok', 'ok']);
  });

  it('a bid that was not accepted goes back to its backer at clearing', () => {
    const c = palisades();
    c.escrows.push({ contractId: 'CBID3', kind: 'bid', bidId: 36n, funder: 'GBACKER3', amount: 10n * U, status: 'released' });
    const chain = [...palisadesChain(), tx('GBACKER3', 'CBID3', '10'), tx('CBID3', FEE, '0.03'), tx('CBID3', 'GBACKER3', '9.97')];
    expect(verdicts(c, chain)).toEqual(['ok', 'ok', 'ok', 'ok']);
  });

  it('flags a funding amount that differs from the core', () => {
    const chain = palisadesChain().map((x) => (x.to === 'CBID1' ? { ...x, amount: 590_000_000n } : x));
    expect(reconcileCase(palisades(), chain).escrows[1]!.issues.join()).toContain('funded 59 on chain');
  });
});

describe('transfersFromHorizon', () => {
  const usdc = { code: 'USDC', issuer: 'GISSUER' };
  const change = (from: string, to: string, amount: string, code = 'USDC') => ({ asset_type: 'credit_alphanum4', asset_code: code, asset_issuer: 'GISSUER', type: 'transfer', from, to, amount });
  it('keeps USDC transfers touching our contracts, once, in operation order', () => {
    const op = { id: '2', transaction_hash: 'abc', created_at: '2026-11-22T02:05:36Z', asset_balance_changes: [change('CBID1', FEE, '0.1800000'), change('CBID1', BUYER, '59.8200000'), change('COTHER', BUYER, '1'), change('CBID1', BUYER, '1', 'XLM')] };
    const failed = { ...op, id: '3', transaction_successful: false };
    const earlier = { id: '1', transaction_hash: 'def', created_at: '', asset_balance_changes: [change(B1, 'CBID1', '60.0000000')] };
    const out = transfersFromHorizon([op, op, failed, earlier], new Set(['CBID1']), usdc);
    expect(out.map((x) => [x.txHash, x.from, x.to, x.amount])).toEqual([
      ['def', B1, 'CBID1', 600_000_000n],
      ['abc', 'CBID1', FEE, 1_800_000n],
      ['abc', 'CBID1', BUYER, 598_200_000n],
    ]);
  });
});
