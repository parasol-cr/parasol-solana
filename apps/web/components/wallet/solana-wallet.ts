'use client';
// Browser side of Solana wallets (D35): Phantom and Solflare inject a provider with connect, signMessage and
// signTransaction. Parasol never sees a key: the wallet signs a sign-in message and the transactions the server
// prepared (already signed by Parasol's admin key as fee payer, so the visitor needs no SOL).
import { Transaction } from '@solana/web3.js';

type SolanaProvider = {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toBase58(): string } | null;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey?: { toBase58(): string } } | void>;
  disconnect?(): Promise<void>;
  signMessage(message: Uint8Array, display?: 'utf8' | 'hex'): Promise<{ signature: Uint8Array } | Uint8Array>;
  signTransaction(tx: Transaction): Promise<Transaction>;
};

type SolanaWindow = Window & {
  phantom?: { solana?: SolanaProvider };
  solflare?: SolanaProvider;
  solana?: SolanaProvider;
};

/** The injected wallet, preferring Phantom, then Solflare, then any other `window.solana`. */
export function solanaProvider(): { provider: SolanaProvider; name: string } | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as SolanaWindow;
  if (w.phantom?.solana?.isPhantom) return { provider: w.phantom.solana, name: 'Phantom' };
  if (w.solflare?.isSolflare) return { provider: w.solflare, name: 'Solflare' };
  if (w.solana) return { provider: w.solana, name: w.solana.isPhantom ? 'Phantom' : 'your Solana wallet' };
  return undefined;
}

/** Wallets inject a moment after load; wait briefly before saying none is installed. */
export async function waitForSolanaProvider(ms = 1500): Promise<ReturnType<typeof solanaProvider>> {
  const start = Date.now();
  for (;;) {
    const found = solanaProvider();
    if (found || Date.now() - start > ms) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
}

export async function connectSolana(): Promise<{ address: string; name: string; provider: SolanaProvider }> {
  const found = await waitForSolanaProvider();
  if (!found) throw new Error('No Solana wallet found. Install Phantom or Solflare and set it to Devnet');
  const res = await found.provider.connect();
  const key = (res && 'publicKey' in res ? res.publicKey : undefined) ?? found.provider.publicKey;
  if (!key) throw new Error(`${found.name} did not share an address`);
  return { address: key.toBase58(), name: found.name, provider: found.provider };
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Signs the sign-in message as UTF-8; returns the 64-byte Ed25519 signature in base64. */
export async function signSolanaMessage(message: string): Promise<string> {
  const found = solanaProvider();
  if (!found) throw new Error('No Solana wallet found');
  const out = await found.provider.signMessage(new TextEncoder().encode(message), 'utf8');
  const sig = out instanceof Uint8Array ? out : out.signature;
  return toBase64(sig);
}

/**
 * Signs a transaction exactly as the server built it (base64 in `xdr`) and returns it base64-encoded, with
 * the admin's fee-payer signature kept. The server rejects it if the wallet changed anything.
 */
export async function signSolanaTransaction(base64: string, expectedSigner: string): Promise<string> {
  const found = solanaProvider();
  if (!found) throw new Error('No Solana wallet found');
  const current = found.provider.publicKey?.toBase58();
  if (current && current !== expectedSigner) throw new Error(`Select the account ${expectedSigner} in ${found.name}`);
  const tx = Transaction.from(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  const signed = await found.provider.signTransaction(tx);
  return toBase64(signed.serialize({ requireAllSignatures: false, verifySignatures: false }));
}
