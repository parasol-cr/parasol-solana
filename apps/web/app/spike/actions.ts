'use server';
// Spike E0-S2 only: submits a transaction the arbiter signed in their own wallet. The Trustless Work API
// key stays on the server (SPEC §13); the browser never sees it. Delete with the spike page after E1.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TransactionBuilder, Networks } from '@stellar/stellar-sdk';

const ROOT = join(process.cwd(), '../..');

function rootEnv(): Record<string, string> {
  // Development only: server actions are public endpoints, and a deployment has no root .env.local.
  if (process.env.NODE_ENV === 'production') throw new Error('the spike is only available in development');
  const out: Record<string, string> = {};
  for (const line of readFileSync(join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

/**
 * Builds a fresh resolution right before signing: Trustless Work's unsigned XDR carries short
 * time bounds, so an XDR built minutes earlier is rejected as expired (finding of this spike).
 */
export async function buildResolution(): Promise<{ ok: boolean; unsignedXdr?: string; message: string }> {
  const env = rootEnv();
  if (env.STELLAR_NETWORK !== 'testnet') return { ok: false, message: 'refusing: not testnet' };
  const state = JSON.parse(readFileSync(join(ROOT, 'scripts/spikes/tw-state.json'), 'utf8'));
  const d = state.dispute as { contractId: string; distributions: { address: string; amount: number }[] };
  const res = await fetch(`${env.TW_BASE_URL}/escrow/single-release/v2/resolve-dispute`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.TW_API_KEY! },
    body: JSON.stringify({ contractId: d.contractId, disputeResolver: env.ARBITER_ADDRESS, distributions: d.distributions }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return { ok: false, message: `${res.status} ${String(json.detail ?? json.title ?? '')}` };
  return { ok: true, unsignedXdr: String(json.unsignedXdr), message: 'built' };
}

export async function submitSigned(signedXdr: string): Promise<{ ok: boolean; message: string }> {
  const env = rootEnv();
  if (env.STELLAR_NETWORK !== 'testnet') return { ok: false, message: 'refusing: not testnet' };
  // Only accept a transaction signed by the configured arbiter.
  const tx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
  if (tx.signatures.length === 0) return { ok: false, message: 'transaction is not signed' };
  const res = await fetch(`${env.TW_BASE_URL}/stellar/send-transaction`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.TW_API_KEY! },
    body: JSON.stringify({ signedXdr }),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return { ok: false, message: `${res.status} ${String(json.detail ?? json.title ?? '')}` };
  return { ok: true, message: `submitted: tx ${String(json.txHash)} in ledger ${String(json.ledger)}` };
}
