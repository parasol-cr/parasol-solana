'use client';
// Spike E0-S2: the arbiter connects their Varial wallet (formerly Freighter) and signs the resolution
// Trustless Work built. Parasol never sees the arbiter's key (D8, D22).
import { useState } from 'react';
import { getAddress, getNetworkDetails, requestAccess, signTransaction } from '@stellar/varial-sdk';
import { buildResolution, submitSigned } from './actions';

const TESTNET = 'Test SDF Network ; September 2015';

export function SignPanel({ arbiter }: { unsignedXdr: string; arbiter: string }) {
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState('Not connected.');
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    try {
      const access = await requestAccess();
      if (access.error) throw new Error(String(access.error.message ?? access.error));
      const { address: a } = await getAddress();
      const net = await getNetworkDetails();
      setAddress(a);
      if (net.networkPassphrase !== TESTNET) setStatus(`Wallet is on "${net.network}". Switch Varial to Test Net.`);
      else if (a !== arbiter) setStatus('Connected account is not the arbiter. Select the Arbiter account in Varial.');
      else setStatus('Connected as the arbiter on Test Net. Ready to sign.');
    } catch (e) {
      setStatus(`Could not connect: ${(e as Error).message}. Is Varial installed and unlocked?`);
    } finally {
      setBusy(false);
    }
  }

  async function signAndSubmit() {
    setBusy(true);
    try {
      setStatus('Building a fresh resolution (XDRs expire within minutes)…');
      const fresh = await buildResolution();
      if (!fresh.ok || !fresh.unsignedXdr) throw new Error(`could not build: ${fresh.message}`);
      setStatus('Approve the transaction in Varial…');
      const signed = await signTransaction(fresh.unsignedXdr, { networkPassphrase: TESTNET, address: arbiter });
      if (signed.error) throw new Error(String(signed.error.message ?? signed.error));
      setStatus('Signed in Varial. Submitting through Trustless Work…');
      const res = await submitSigned(signed.signedTxXdr);
      setStatus(res.ok ? `Done — ${res.message}` : `Submit failed: ${res.message}`);
    } catch (e) {
      setStatus(`Signing failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const ready = address === arbiter && status.startsWith('Connected as the arbiter');
  return (
    <section aria-labelledby="sign-heading" style={{ display: 'grid', gap: 12 }}>
      <h2 id="sign-heading">Arbiter signature</h2>
      <p>Expected arbiter: <code>{arbiter}</code></p>
      <p>Connected: <code>{address || '—'}</code></p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={connect} disabled={busy}>1. Connect Varial</button>
        <button type="button" onClick={signAndSubmit} disabled={busy || !ready}>2. Sign and submit resolution</button>
      </div>
      <p role="status" aria-live="polite"><strong>Status:</strong> {status}</p>
    </section>
  );
}
