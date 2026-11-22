// E9-S1, E9-S2 and E9-T2: access flags on request creation and settlement, and structured settlement events.
// Flags are passed explicitly; with no env vars set they are off (the test-network default).
import type { PGlite } from '@electric-sql/pglite';
import { attestationMessage, InMemoryEscrow, type AccessRules, type Attestation } from '@parasol/core';
import { createBid, createEscrow, createProtection, createRequest, getRequest, updateEscrow, updateRequestStatus, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { Keypair } from '@stellar/stellar-sdk';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessConfig, attestationHash, verifyStellarSignature } from '../lib/config';
import { loadFixtures } from '../lib/fixtures';
import { formatEvent, setLogSink } from '../lib/log';
import { createRequestApi, listOpenRequestsApi } from '../lib/requests-api';
import { postProtectionOutcome, settleProtection } from '../lib/settlement';

const DAY = 86_400;
const USDC = 1_000_000n;
const verifierKey = Keypair.random();
const VERIFIER = verifierKey.publicKey();
const BUYER = Keypair.random().publicKey();
const BACKER = `G${'A'.repeat(55)}`;
const ARBITER = `G${'R'.repeat(55)}`;

function attest(wallet: string, capValue: bigint, expiresAt: number): Attestation {
  const sig = Buffer.from(verifierKey.sign(Buffer.from(attestationMessage(wallet, capValue, expiresAt), 'utf8'))).toString('base64');
  return { verifier: VERIFIER, level: 1, capValue, expiresAt, sig };
}
const attJson = (a: Attestation) => ({ ...a, capValue: a.capValue.toString() });

const RULES: AccessRules = {
  allowedRegions: [{ name: 'US-CA', minLonMicro: -124_500_000, minLatMicro: 32_500_000, maxLonMicro: -114_000_000, maxLatMicro: 42_000_000 }],
  kycThreshold: 200_000n * USDC,
  approvedVerifiers: [VERIFIER],
};

let db: Db;
let client: PGlite;
let lines: string[] = [];

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec('truncate table arbiter_actions, outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
  lines = [];
  setLogSink((l) => lines.push(l));
});

afterEach(() => setLogSink(undefined));

const now = () => Math.floor(Date.now() / 1000);

function body(over: Record<string, unknown> = {}, exposure: Record<string, unknown> = {}) {
  const auctionEnd = now() + 3 * DAY;
  return {
    buyer: BUYER,
    templateId: 'wildfire.perimeter',
    lat: '34.052235',
    lon: '-118.5',
    limit: (100_000n * USDC).toString(),
    maxRateBps: 500,
    auctionEnd,
    termStart: auctionEnd + 14 * DAY,
    termEnd: auctionEnd + 14 * DAY + 365 * DAY,
    exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString(), ...exposure },
    exposed: true,
    ...over,
  };
}

describe('access config (E9-S1)', () => {
  it('is off when no variables are set', () => {
    expect(accessConfig({})).toEqual({ approvedVerifiers: [] });
  });

  it('parses regions, threshold and verifiers', () => {
    const rules = accessConfig({ ALLOWED_REGIONS: 'CR:-86.0,8.0,-82.5,11.3; X:1,2,3,4', KYC_THRESHOLD: '5000000', ATTESTATION_VERIFIERS: ` ${VERIFIER} ` });
    expect(rules.allowedRegions).toEqual([
      { name: 'CR', minLonMicro: -86_000_000, minLatMicro: 8_000_000, maxLonMicro: -82_500_000, maxLatMicro: 11_300_000 },
      { name: 'X', minLonMicro: 1_000_000, minLatMicro: 2_000_000, maxLonMicro: 3_000_000, maxLatMicro: 4_000_000 },
    ]);
    expect(rules.kycThreshold).toBe(5_000_000n);
    expect(rules.approvedVerifiers).toEqual([VERIFIER]);
  });

  it('rejects malformed values', () => {
    expect(() => accessConfig({ ALLOWED_REGIONS: 'CR:1,2,3' })).toThrow();
    expect(() => accessConfig({ KYC_THRESHOLD: '1.5' })).toThrow();
    expect(() => accessConfig({ ATTESTATION_VERIFIERS: 'nope' })).toThrow();
  });

  it('verifies real Stellar signatures', () => {
    const a = attest(BUYER, 1n, 2);
    expect(verifyStellarSignature(VERIFIER, attestationMessage(BUYER, 1n, 2), a.sig)).toBe(true);
    expect(verifyStellarSignature(VERIFIER, attestationMessage(BACKER, 1n, 2), a.sig)).toBe(false);
    expect(verifyStellarSignature(VERIFIER, 'x', 'not base64!')).toBe(false);
  });
});

describe('request creation with access flags (E9-S1, E9-S2)', () => {
  it('leaves the demo flow unchanged with the flags off', async () => {
    const res = await createRequestApi(db, body({ limit: (400_000n * USDC).toString() }), now(), { access: { approvedVerifiers: [] } });
    expect(res.status).toBe(201);
  });

  it('rejects a request outside the allowed regions and hides such markets', async () => {
    const res = await createRequestApi(db, body({ lat: '9.9', lon: '-84.0' }), now(), { access: RULES });
    expect(res.status).toBe(400);
    expect((res.body as { error: string }).error).toMatch(/not open for requests at this location/);

    await createRequestApi(db, body({ lat: '9.9', lon: '-84.0' }), now(), { access: { approvedVerifiers: [] } });
    await createRequestApi(db, body(), now(), { access: RULES });
    const list = (await listOpenRequestsApi(db, RULES)).body as { requests: { lat: string }[] };
    expect(list.requests.map((r) => r.lat)).toEqual(['34.052235']);
  });

  it('rejects a limit above the threshold without an attestation', async () => {
    const res = await createRequestApi(db, body({ limit: (300_000n * USDC).toString() }), now(), { access: RULES });
    expect(res.status).toBe(400);
    expect((res.body as { error: string }).error).toMatch(/needs an exposure attestation/);
  });

  it('rejects an attestation from an unapproved verifier, for another wallet, or expired', async () => {
    const limit = (300_000n * USDC).toString();
    const cases = [
      { ...attest(BUYER, 400_000n * USDC, now() + DAY), verifier: BACKER },
      attest(BACKER, 400_000n * USDC, now() + DAY),
      attest(BUYER, 400_000n * USDC, now() - 1),
      attest(BUYER, 250_000n * USDC, now() + DAY),
    ];
    for (const a of cases) {
      const res = await createRequestApi(db, body({ limit }, { attestation: attJson(a) }), now(), { access: RULES });
      expect(res.status).toBe(400);
      expect((res.body as { error: string }).error).toMatch(/attestation was not accepted/);
    }
  });

  it('accepts a valid attestation, stores it and shows only its terms and hash', async () => {
    const a = attest(BUYER, 400_000n * USDC, now() + 30 * DAY);
    const res = await createRequestApi(db, body({ limit: (300_000n * USDC).toString() }, { attestation: attJson(a) }), now(), { access: RULES });
    expect(res.status).toBe(201);
    const req = (res.body as { request: { id: string; exposure: { attestation: Record<string, unknown> } } }).request;
    expect(req.exposure.attestation).toEqual({ verifier: VERIFIER, level: 1, capValue: a.capValue.toString(), expiresAt: a.expiresAt, hash: attestationHash(BUYER, a) });
    expect((await getRequest(db, BigInt(req.id)))?.exposure.attestation).toEqual(a);

    const line = JSON.parse(lines.at(-1)!);
    expect(line).toMatchObject({ event: 'parasol.settlement', step: 'request.created', protectionId: req.id, attestationHash: attestationHash(BUYER, a) });
    expect(JSON.stringify(line)).not.toContain(BUYER);
  });
});

// A triggered Palisades protection of 300,000 USDC fully backed by one escrow.
async function seedTriggered(attestation?: Attestation): Promise<{ id: bigint; escrow: InMemoryEscrow }> {
  const escrow = new InMemoryEscrow(0, ARBITER);
  const termStart = Date.parse('2024-07-01T00:00:00Z') / 1000;
  const amount = 300_000n * USDC;
  const req = await createRequest(db, {
    buyer: BUYER,
    templateId: 'wildfire.perimeter',
    templateVersion: 1,
    latMicro: 34_045_000,
    lonMicro: -118_535_000,
    params: { radiusM: 100, minAcres: 100, minIgnitionDistanceM: 2000 },
    limit: amount,
    minFill: amount,
    maxRateBps: 500,
    termStart,
    termEnd: Date.parse('2025-07-01T00:00:00Z') / 1000,
    auctionEnd: termStart - 14 * DAY,
    depositEscrowId: null,
    exposure: { kind: 'home', declaredValue: 450_000n * USDC, ...(attestation ? { attestation } : {}) },
  });
  await updateRequestStatus(db, req.id, 'cleared');
  const bid = await createBid(db, { requestId: req.id, backer: BACKER, capacity: amount, rateBps: 300, placedAt: termStart - 20 * DAY });
  const cid = await escrow.create({ engagementId: `bid:${bid.id}`, kind: 'bid', receiver: BACKER, amount, title: 'bid' });
  const tx = await escrow.prepareFund(cid, BACKER, amount);
  await escrow.submitSigned(tx, InMemoryEscrow.sign(tx, BACKER));
  await createEscrow(db, { contractId: cid, kind: 'bid', requestId: req.id, bidId: bid.id, funder: BACKER, buyer: BUYER, resolver: 'resolver', platform: 'platform', amount });
  await updateEscrow(db, cid, { funded: amount, status: 'funded' });
  await createProtection(db, { requestId: req.id, filledLimit: amount, clearingRateBps: 300, price: 9_000n * USDC, shares: [{ backer: BACKER, bidId: bid.id, amount }] });
  return { id: req.id, escrow };
}

describe('settlement above the threshold (E9-S2) and settlement events (E9-T2)', () => {
  const t0 = Date.parse('2026-11-21T12:00:00Z') / 1000;
  const after = t0 + 601;

  it('waits while the attestation has expired, and moves once it is valid', async () => {
    const expired = attest(BUYER, 400_000n * USDC, t0 + 300);
    const { id, escrow } = await seedTriggered(expired);
    expect((await postProtectionOutcome(db, id, t0, loadFixtures(), 600)).ok).toBe(true);

    const waiting = await settleProtection(db, escrow, id, after, 600, { access: RULES });
    expect(waiting.shares[0]).toMatchObject({ result: 'waiting' });
    expect(waiting.shares[0]!.reason).toMatch(/attestation has expired/);
    expect(lines.map((l) => JSON.parse(l).step)).toEqual(['outcome.posted', 'settlement.waiting']);

    // With the flags off (the test network), the same protection settles as before.
    const moved = await settleProtection(db, escrow, id, after, 600, { access: { approvedVerifiers: [] } });
    expect(moved.shares[0]).toMatchObject({ result: 'queued_for_arbiter' });
    const steps = lines.map((l) => JSON.parse(l));
    expect(steps.map((s) => s.step)).toEqual(['outcome.posted', 'settlement.waiting', 'settlement.dispute_opened', 'settlement.queued_for_arbiter']);
    expect(steps[2]).toMatchObject({ protectionId: id.toString(), bidId: '1', amount: (300_000n * USDC).toString() });
    expect(steps[2].txHash).toEqual(expect.any(String));
    for (const s of steps) expect(JSON.stringify(s)).not.toMatch(/G[A-Z2-7]{55}/);
  });

  it('settles at once with a valid attestation above the threshold', async () => {
    const { id, escrow } = await seedTriggered(attest(BUYER, 400_000n * USDC, after + DAY));
    await postProtectionOutcome(db, id, t0, loadFixtures(), 600);
    const r = await settleProtection(db, escrow, id, after, 600, { access: RULES });
    expect(r.shares[0]).toMatchObject({ result: 'queued_for_arbiter' });
  });
});

describe('log format (E9-T2)', () => {
  it('writes ids, step and tx hash as one JSON object, money as strings, and drops unknown fields', () => {
    const line = formatEvent(
      'settlement.error',
      { protectionId: 7n, txHash: 'abc', amount: 5n, reason: `escrow receiver ${BACKER} is not the backer`, ...({ buyer: BACKER } as object) },
      new Date(0),
    );
    expect(line).toEqual({
      ts: '1970-01-01T00:00:00.000Z',
      level: 'warn',
      event: 'parasol.settlement',
      step: 'settlement.error',
      protectionId: '7',
      txHash: 'abc',
      amount: '5',
      reason: 'escrow receiver G… is not the backer',
    });
  });

  it('uses null when there is no transaction', () => {
    expect(formatEvent('request.created', { protectionId: '1' }).txHash).toBeNull();
  });
});
