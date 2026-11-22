import { describe, expect, it } from 'vitest';
import {
  ACCESS_OFF,
  attestationMessage,
  checkAttestation,
  checkRequestAccess,
  payoutWaitReason,
  regionAllowed,
  type AccessRules,
  type Attestation,
  type VerifySignature,
} from '../src/index';

const WALLET = `G${'A'.repeat(55)}`;
const VERIFIER = `G${'B'.repeat(55)}`;
const NOW = 1_800_000_000;

// A fake signature scheme: the "signature" is the verifier plus the message.
const sign = (verifier: string, msg: string) => `${verifier}|${msg}`;
const verify: VerifySignature = (verifier, msg, sig) => sig === sign(verifier, msg);

function att(over: Partial<Attestation> = {}, wallet = WALLET): Attestation {
  const base = { verifier: VERIFIER, level: 1 as const, capValue: 500n, expiresAt: NOW + 3600, ...over };
  return { ...base, sig: over.sig ?? sign(base.verifier, attestationMessage(wallet, base.capValue, base.expiresAt)) };
}

const CR = { name: 'CR', minLonMicro: -86_000_000, minLatMicro: 8_000_000, maxLonMicro: -82_500_000, maxLatMicro: 11_300_000 };
const ON: AccessRules = { allowedRegions: [CR], kycThreshold: 100n, approvedVerifiers: [VERIFIER] };
const inCR = { lonMicro: -84_000_000, latMicro: 10_000_000 };

describe('access controls (SPEC §14, E9-S1/S2)', () => {
  it('lets everything through when the flags are off', () => {
    expect(() => checkRequestAccess(ACCESS_OFF, { wallet: WALLET, lonMicro: 0, latMicro: 0, limit: 10n ** 15n, now: NOW }, verify)).not.toThrow();
    expect(payoutWaitReason(ACCESS_OFF, { wallet: WALLET, amount: 10n ** 15n, now: NOW }, verify)).toBeUndefined();
  });

  it('rejects requests outside the allowed regions', () => {
    expect(() => checkRequestAccess(ON, { wallet: WALLET, lonMicro: -118_500_000, latMicro: 34_000_000, limit: 1n, now: NOW }, verify)).toThrow(
      'location outside the allowed regions',
    );
    expect(() => checkRequestAccess(ON, { wallet: WALLET, ...inCR, limit: 1n, now: NOW }, verify)).not.toThrow();
  });

  it('handles regions that cross the antimeridian', () => {
    const fiji: AccessRules = { approvedVerifiers: [], allowedRegions: [{ name: 'FJ', minLonMicro: 177_000_000, minLatMicro: -21_000_000, maxLonMicro: -178_000_000, maxLatMicro: -12_000_000 }] };
    expect(regionAllowed(fiji, 179_000_000, -17_000_000)).toBe(true);
    expect(regionAllowed(fiji, -179_000_000, -17_000_000)).toBe(true);
    expect(regionAllowed(fiji, 0, -17_000_000)).toBe(false);
  });

  it('requires an attestation only above the threshold', () => {
    expect(() => checkRequestAccess(ON, { wallet: WALLET, ...inCR, limit: 100n, now: NOW }, verify)).not.toThrow();
    expect(() => checkRequestAccess(ON, { wallet: WALLET, ...inCR, limit: 101n, now: NOW }, verify)).toThrow('requires an attestation');
    expect(() => checkRequestAccess(ON, { wallet: WALLET, ...inCR, limit: 101n, attestation: att(), now: NOW }, verify)).not.toThrow();
  });

  it('rejects unapproved, forged, other-wallet, expired or too-small attestations', () => {
    const ctx = { wallet: WALLET, amount: 200n, now: NOW, approvedVerifiers: [VERIFIER], verify };
    expect(() => checkAttestation(att({ verifier: `G${'C'.repeat(55)}` }), ctx)).toThrow('not approved');
    expect(() => checkAttestation(att({ sig: 'forged' }), ctx)).toThrow('signature');
    expect(() => checkAttestation(att({}, `G${'D'.repeat(55)}`), ctx)).toThrow('signature');
    expect(() => checkAttestation(att({ expiresAt: NOW }), ctx)).toThrow('expired');
    expect(() => checkAttestation(att({ capValue: 199n }), ctx)).toThrow('cap value');
    expect(() => checkAttestation(att(), ctx)).not.toThrow();
  });

  it('makes a payout above the threshold wait while the attestation is missing or expired', () => {
    expect(payoutWaitReason(ON, { wallet: WALLET, amount: 100n, now: NOW }, verify)).toBeUndefined();
    expect(payoutWaitReason(ON, { wallet: WALLET, amount: 200n, now: NOW }, verify)).toMatch(/needs a valid attestation/);
    expect(payoutWaitReason(ON, { wallet: WALLET, amount: 200n, attestation: att(), now: NOW + 3600 }, verify)).toMatch(/expired/);
    expect(payoutWaitReason(ON, { wallet: WALLET, amount: 200n, attestation: att(), now: NOW }, verify)).toBeUndefined();
  });
});
