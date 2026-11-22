// Access-control flags (E9-S1, E9-S2; SPEC §14, D18). Server only. Every flag is off when its variable is unset,
// which is the test-network default: only the L0 exposure rules (D24) apply.
//
//   ALLOWED_REGIONS        name:minLon,minLat,maxLon,maxLat;…  (decimal degrees, at most 6 decimals)
//                          e.g. "CR:-86.0,8.0,-82.5,11.3". Requests outside every region are rejected.
//   KYC_THRESHOLD          USDC base units. Requests with a limit above it, and payouts above it, need an
//                          L1 attestation from an approved verifier.
//   ATTESTATION_VERIFIERS  comma-separated Stellar addresses (G…) whose attestations are accepted.
import { createHash } from 'node:crypto';
import { ACCESS_OFF, attestationMessage, type AccessRules, type Attestation, type Region, type VerifySignature } from '@parasol/core';
import { Keypair } from '@stellar/stellar-sdk';
import { MICRO_DEGREE_DECIMALS, parseScaled } from './units';

const G_ADDRESS = /^G[A-Z2-7]{55}$/;

function parseRegions(raw: string): Region[] {
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = /^([^:]+):(.+)$/.exec(entry);
      const nums = m?.[2]?.split(',').map((n) => n.trim());
      if (!m || !nums || nums.length !== 4) throw new Error(`ALLOWED_REGIONS entry "${entry}" must be name:minLon,minLat,maxLon,maxLat`);
      const [minLon, minLat, maxLon, maxLat] = nums.map((n) => Number(parseScaled(n, MICRO_DEGREE_DECIMALS, { allowNegative: true }))) as [
        number,
        number,
        number,
        number,
      ];
      if (minLat > maxLat) throw new Error(`ALLOWED_REGIONS entry "${entry}": minLat is above maxLat`);
      return { name: m[1]!.trim(), minLonMicro: minLon, minLatMicro: minLat, maxLonMicro: maxLon, maxLatMicro: maxLat };
    });
}

/** Reads the access flags from `env` (defaults to process.env). Unset or empty = off. */
export function accessConfig(env: Record<string, string | undefined> = process.env): AccessRules {
  const rules: AccessRules = { ...ACCESS_OFF, approvedVerifiers: [] };
  const regions = env.ALLOWED_REGIONS?.trim();
  if (regions) rules.allowedRegions = parseRegions(regions);
  const threshold = env.KYC_THRESHOLD?.trim();
  if (threshold) {
    if (!/^\d+$/.test(threshold)) throw new Error('KYC_THRESHOLD must be a whole number of USDC base units');
    rules.kycThreshold = BigInt(threshold);
  }
  const verifiers = (env.ATTESTATION_VERIFIERS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  for (const v of verifiers) if (!G_ADDRESS.test(v)) throw new Error(`ATTESTATION_VERIFIERS: "${v}" is not a Stellar address`);
  rules.approvedVerifiers = verifiers;
  return rules;
}

/** Ed25519 check of a base64 signature by the verifier's Stellar key over the UTF-8 attestation message. */
export const verifyStellarSignature: VerifySignature = (verifier, message, sig) => {
  try {
    return Keypair.fromPublicKey(verifier).verify(Buffer.from(message, 'utf8'), Buffer.from(sig, 'base64'));
  } catch {
    return false;
  }
};

/** SHA-256 (hex) of the attestation as signed, for logs and the public request view; never the documents. */
export function attestationHash(wallet: string, a: Attestation): string {
  return createHash('sha256')
    .update(`${attestationMessage(wallet, a.capValue, a.expiresAt)}\nverifier:${a.verifier}\nsig:${a.sig}`)
    .digest('hex');
}
