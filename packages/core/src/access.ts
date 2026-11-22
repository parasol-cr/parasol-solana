// Access controls on the path to real money (SPEC §14, D18, D24). Every rule here is off unless configured:
// on the test network only the L0 exposure rules (exposure.ts) apply. Integer arithmetic only (SPEC §1).
//
// - Geographic filter: `allowedRegions`; a request whose point is outside every region is rejected.
// - Tiered identity / L1 exposure: above `kycThreshold`, a request needs a valid attestation from an
//   approved verifier, and a payout above it needs one that is still valid at settlement.
//
// Signature checks are injected (`VerifySignature`) so this package stays free of crypto dependencies.

/** An L1 attestation (SPEC §5 `exposure.attestation`). Documents stay with the verifier. */
export type Attestation = { verifier: string; level: 1; capValue: bigint; expiresAt: number; sig: string };

/** A rectangle in integer micro-degrees. `minLonMicro > maxLonMicro` means it crosses the antimeridian. */
export type Region = { name: string; minLonMicro: number; minLatMicro: number; maxLonMicro: number; maxLatMicro: number };

export type AccessRules = {
  /** Undefined = filter off. */
  allowedRegions?: readonly Region[];
  /** USDC base units. Undefined = threshold off. */
  kycThreshold?: bigint;
  /** Stellar addresses whose attestations are accepted. */
  approvedVerifiers: readonly string[];
};

/** Off by default: no region filter, no threshold, no verifiers. */
export const ACCESS_OFF: AccessRules = { approvedVerifiers: [] };

/** True if `sig` is the verifier's signature over `message`. */
export type VerifySignature = (verifier: string, message: string, sig: string) => boolean;

/** The exact text a verifier signs: `{ wallet, capValue, expiresAt }` in a fixed, versioned layout. */
export function attestationMessage(wallet: string, capValue: bigint, expiresAt: number): string {
  if (!Number.isSafeInteger(expiresAt)) throw new Error('expiresAt must be whole unix seconds');
  return ['parasol-attestation:v1', `wallet:${wallet}`, `capValue:${capValue.toString()}`, `expiresAt:${expiresAt}`].join('\n');
}

export function inRegion(r: Region, lonMicro: number, latMicro: number): boolean {
  if (latMicro < r.minLatMicro || latMicro > r.maxLatMicro) return false;
  return r.minLonMicro <= r.maxLonMicro
    ? lonMicro >= r.minLonMicro && lonMicro <= r.maxLonMicro
    : lonMicro >= r.minLonMicro || lonMicro <= r.maxLonMicro;
}

/** True when the filter is off or the point lies in at least one allowed region. */
export function regionAllowed(rules: AccessRules, lonMicro: number, latMicro: number): boolean {
  return rules.allowedRegions === undefined || rules.allowedRegions.some((r) => inRegion(r, lonMicro, latMicro));
}

/** True when the threshold is on and `amount` is above it. */
export function aboveKycThreshold(rules: AccessRules, amount: bigint): boolean {
  return rules.kycThreshold !== undefined && amount > rules.kycThreshold;
}

/**
 * Throws unless `att` is a valid attestation for `wallet` covering `amount` at time `now`:
 * level 1, from an approved verifier, signed over `{ wallet, capValue, expiresAt }`, not expired,
 * and `amount ≤ capValue`.
 */
export function checkAttestation(
  att: Attestation,
  ctx: { wallet: string; amount: bigint; now: number; approvedVerifiers: readonly string[]; verify: VerifySignature },
): void {
  if (att.level !== 1) throw new Error('attestation level must be 1');
  if (!ctx.approvedVerifiers.includes(att.verifier)) throw new Error('attestation verifier is not approved');
  if (att.capValue <= 0n) throw new Error('attestation cap value must be positive');
  if (!ctx.verify(att.verifier, attestationMessage(ctx.wallet, att.capValue, att.expiresAt), att.sig)) {
    throw new Error('attestation signature is not valid for this wallet');
  }
  if (att.expiresAt <= ctx.now) throw new Error('attestation has expired');
  if (ctx.amount > att.capValue) throw new Error('amount above the attested cap value');
}

/**
 * Request-time access check (E9-S1, E9-S2). Throws with a rule message. An attestation that is sent is always
 * checked, so a stored attestation is always genuine; it is required only above `kycThreshold`.
 */
export function checkRequestAccess(
  rules: AccessRules,
  req: { wallet: string; lonMicro: number; latMicro: number; limit: bigint; attestation?: Attestation | undefined; now: number },
  verify: VerifySignature,
): void {
  if (!regionAllowed(rules, req.lonMicro, req.latMicro)) throw new Error('location outside the allowed regions');
  if (req.attestation) {
    checkAttestation(req.attestation, { wallet: req.wallet, amount: req.limit, now: req.now, approvedVerifiers: rules.approvedVerifiers, verify });
  } else if (aboveKycThreshold(rules, req.limit)) {
    throw new Error('limit above the identity threshold requires an attestation');
  }
}

/**
 * Settlement-time check (E9-S2): a payout above `kycThreshold` needs an attestation still valid at `now`.
 * Returns the reason settlement must wait, or undefined when it may proceed.
 */
export function payoutWaitReason(
  rules: AccessRules,
  p: { wallet: string; amount: bigint; attestation?: Attestation | undefined; now: number },
  verify: VerifySignature,
): string | undefined {
  if (!aboveKycThreshold(rules, p.amount)) return undefined;
  if (!p.attestation) return 'payout above the identity threshold needs a valid attestation';
  try {
    checkAttestation(p.attestation, { wallet: p.wallet, amount: p.amount, now: p.now, approvedVerifiers: rules.approvedVerifiers, verify });
    return undefined;
  } catch (e) {
    return `payout above the identity threshold is waiting: ${(e as Error).message}`;
  }
}
