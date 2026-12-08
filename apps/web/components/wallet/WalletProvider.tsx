'use client';
// Wallet login for the whole app (D8, D16, D27). Connecting the wallet is signing in: Varial signs a short
// message, the server checks it and keeps the address in an HttpOnly cookie, and every screen (new request,
// deposit, bids) uses that address. Parasol never sees a key.
// - Real escrow: Varial (formerly Freighter) on Test Net.
// - Solana escrow (D35): Phantom or Solflare on Devnet (components/wallet/solana-wallet.ts).
// - In-memory escrow (dev, tests): a simulated wallet that acts as any address with InMemoryEscrow.sign.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getNetworkDetails, isConnected, requestAccess, signMessage, signTransaction } from '@stellar/varial-sdk';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';
import { addressHint, isChainAddress, isSolana } from '../../lib/chain';
import { connectSolana, signSolanaMessage, signSolanaTransaction } from './solana-wallet';
import { errorText } from '../../lib/error-text';

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

export type WalletMode = 'varial' | 'solana' | 'dev';
const liveMode = (): WalletMode => (isSolana() ? 'solana' : 'varial');

export type Wallet = {
  mode: WalletMode;
  /** The signed-in address ('' when signed out). In dev mode, also what is being typed. */
  address: string;
  /** True once the server holds a session for `address` (and Varial is on Test Net). */
  ready: boolean;
  status: string;
  busy: boolean;
  /** Connects Varial and signs in. With the in-memory escrow it signs in as the Varial address; rejects if Varial is unavailable. */
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** Dev mode only: act as any address (signs in once the address is complete). */
  setDevAddress: (address: string) => void;
  /** Signs the transaction exactly as built; the caller must have prepared it a moment ago. */
  sign: (tx: UnsignedTx) => Promise<string>;
};

const WalletContext = createContext<Wallet | null>(null);

async function api(method: string, path: string, body?: unknown): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  return { ok: res.ok, json: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
}

/** True when the Varial extension answers within a moment; without it, requestAccess would wait forever. */
async function varialAvailable(): Promise<boolean> {
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1500));
  const probe = isConnected()
    .then((r) => r.isConnected === true)
    .catch(() => false);
  return Promise.race([probe, timeout]);
}

/** Varial answers with a base64 string (current) or a Buffer (older versions). */
function signatureText(signed: unknown): string {
  if (typeof signed === 'string') return signed;
  if (signed && typeof signed === 'object') {
    const data = (signed as { data?: number[] }).data ?? Array.from(signed as Uint8Array);
    return btoa(String.fromCharCode(...data));
  }
  throw new Error('the wallet returned no signature');
}

/**
 * `escrowAdapter` is only a first guess: pages can be prerendered at build time, so the server's answer
 * (GET /api/session → devWallets) decides the mode at runtime.
 */
export function WalletProvider({ escrowAdapter, children }: { escrowAdapter?: string; children: ReactNode }) {
  const [mode, setMode] = useState<WalletMode>(escrowAdapter === 'memory' ? 'dev' : liveMode());
  const [address, setAddress] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(mode === 'dev' ? 'Simulated wallet: enter the address to act as.' : 'Not connected.');

  // A session survives reloads and navigation: ask the server who is signed in.
  useEffect(() => {
    let live = true;
    void api('GET', '/api/session').then(({ json }) => {
      if (!live) return;
      const dev = json.devWallets === true;
      setMode(dev ? 'dev' : liveMode());
      if (typeof json.address !== 'string') {
        setStatus(dev ? 'Simulated wallet: enter the address to act as.' : 'Not connected.');
        return;
      }
      setAddress(json.address);
      setReady(true);
      setStatus(dev ? 'Simulated wallet (in-memory escrow only).' : isSolana() ? 'Signed in with your Solana wallet on Devnet.' : 'Signed in with Varial on Test Net.');
    });
    return () => {
      live = false;
    };
  }, []);

  const connect = useCallback(async () => {
    if (mode === 'dev') {
      // In-memory escrow: no signature is needed, but take the address from Varial when it is there.
      setBusy(true);
      if (isSolana()) {
        try {
          const { address: a, name } = await connectSolana();
          const { ok, json } = await api('POST', '/api/session', { devAddress: a });
          if (!ok) throw new Error(String(json.error ?? 'sign-in was refused'));
          setAddress(a);
          setReady(true);
          setStatus(`Simulated wallet (in-memory escrow only), using your ${name} address.`);
        } catch (e) {
          setReady(false);
          setStatus(`Could not reach a Solana wallet (${(e as Error).message}). Enter an address to act as.`);
          throw e;
        } finally {
          setBusy(false);
        }
        return;
      }
      try {
        if (!(await varialAvailable())) throw new Error('Varial is not installed');
        const access = await requestAccess();
        if (access.error || !isChainAddress(access.address ?? '')) {
          throw new Error(String(access.error?.message ?? access.error ?? 'no address'));
        }
        const { ok, json } = await api('POST', '/api/session', { devAddress: access.address });
        if (!ok) throw new Error(String(json.error ?? 'sign-in was refused'));
        setAddress(access.address);
        setReady(true);
        setStatus('Simulated wallet (in-memory escrow only), using your Varial address.');
      } catch (e) {
        setReady(false);
        setStatus(`Could not reach Varial (${(e as Error).message}). Enter an address to act as.`);
        throw e;
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    if (mode === 'solana') {
      try {
        const { address: a, name } = await connectSolana();
        const challenge = await api('POST', '/api/session/challenge', { address: a });
        if (!challenge.ok) throw new Error(String(challenge.json.error ?? 'could not start sign-in'));
        setStatus(`Approve the sign-in message in ${name}…`);
        const signature = await signSolanaMessage(String(challenge.json.message));
        const session = await api('POST', '/api/session', { token: challenge.json.token, signature });
        if (!session.ok) throw new Error(String(session.json.error ?? 'sign-in was refused'));
        setAddress(String(session.json.address));
        setReady(true);
        setStatus(`Signed in with ${name} on Solana Devnet.`);
      } catch (e) {
        setReady(false);
        setStatus(`Could not connect: ${errorText(e)}. Is Phantom or Solflare installed, unlocked and on Devnet?`);
      } finally {
        setBusy(false);
      }
      return;
    }
    try {
      if (!(await varialAvailable())) throw new Error('Varial is not installed in this browser');
      const access = await requestAccess();
      if (access.error) throw new Error(String(access.error.message ?? access.error));
      const net = await getNetworkDetails();
      if (net.networkPassphrase !== TESTNET_PASSPHRASE) {
        setReady(false);
        setStatus(`Varial is on "${net.network}". Switch it to Test Net and connect again.`);
        return;
      }
      const challenge = await api('POST', '/api/session/challenge', { address: access.address });
      if (!challenge.ok) throw new Error(String(challenge.json.error ?? 'could not start sign-in'));
      setStatus('Approve the sign-in message in Varial…');
      const signed = await signMessage(String(challenge.json.message), { networkPassphrase: TESTNET_PASSPHRASE, address: access.address });
      if (signed.error) throw new Error(String(signed.error.message ?? signed.error));
      const session = await api('POST', '/api/session', { token: challenge.json.token, signature: signatureText(signed.signedMessage) });
      if (!session.ok) throw new Error(String(session.json.error ?? 'sign-in was refused'));
      setAddress(String(session.json.address));
      setReady(true);
      setStatus('Signed in with Varial on Test Net.');
    } catch (e) {
      setReady(false);
      setStatus(`Could not connect: ${errorText(e)}. Is Varial installed and unlocked?`);
    } finally {
      setBusy(false);
    }
  }, [mode]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      await api('DELETE', '/api/session');
      setAddress('');
      setReady(false);
      setStatus(mode === 'dev' ? 'Simulated wallet: enter the address to act as.' : 'Not connected.');
    } finally {
      setBusy(false);
    }
  }, [mode]);

  const setDevAddress = useCallback(
    (a: string) => {
      if (mode !== 'dev') return;
      const v = a.trim();
      setAddress(v);
      setReady(false);
      if (!isChainAddress(v)) {
        setStatus(addressHint());
        return;
      }
      void api('POST', '/api/session', { devAddress: v }).then(({ ok, json }) => {
        setReady(ok);
        setStatus(ok ? 'Simulated wallet (in-memory escrow only).' : String(json.error ?? 'Could not sign in.'));
      });
    },
    [mode],
  );

  const sign = useCallback(
    async (tx: UnsignedTx): Promise<string> => {
      if (!ready) throw new Error('Connect a wallet first.');
      if (tx.signer !== address) throw new Error(`This transaction must be signed by ${tx.signer}, not ${address}.`);
      if (mode === 'dev') return InMemoryEscrow.sign(tx, address);
      if (mode === 'solana') return signSolanaTransaction(tx.xdr, address);
      const signed = await signTransaction(tx.xdr, { networkPassphrase: TESTNET_PASSPHRASE, address });
      if (signed.error) throw new Error(String(signed.error.message ?? signed.error));
      return signed.signedTxXdr;
    },
    [address, mode, ready],
  );

  const value = useMemo<Wallet>(
    () => ({ mode, address, ready, status, busy, connect, disconnect, setDevAddress, sign }),
    [mode, address, ready, status, busy, connect, disconnect, setDevAddress, sign],
  );
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): Wallet {
  const w = useContext(WalletContext);
  if (!w) throw new Error('useWallet must be used inside <WalletProvider>');
  return w;
}
