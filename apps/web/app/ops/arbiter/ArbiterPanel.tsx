'use client';
// The arbiter connects Varial (formerly Freighter), and each resolution is built at the moment of signing
// (XDRs expire within minutes), signed in the wallet and submitted. Parasol never sees the arbiter's key (D22).
import { useState } from 'react';
import { getAddress, getNetworkDetails, requestAccess, signTransaction } from '@stellar/varial-sdk';
import { prepareResolution, simulateSignature, submitResolution } from './actions';
import { Badge } from '../../../components/Badge';
import { Button } from '../../../components/Button';
import { Callout } from '../../../components/Callout';
import { Card } from '../../../components/Card';
import { Field, Input } from '../../../components/Field';

const TESTNET = 'Test SDF Network ; September 2015';

export function ArbiterPanel({ arbiter, actionIds, inMemory }: { arbiter: string; actionIds: string[]; inMemory: boolean }) {
  const [address, setAddress] = useState('');
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Not connected.');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [done, setDone] = useState<Record<string, string>>({});

  async function connect() {
    setBusy(true);
    try {
      const access = await requestAccess();
      if (access.error) throw new Error(String(access.error.message ?? access.error));
      const { address: a } = await getAddress();
      const net = await getNetworkDetails();
      setAddress(a);
      const ok = net.networkPassphrase === TESTNET && a === arbiter;
      setReady(ok);
      if (net.networkPassphrase !== TESTNET) setStatus(`Wallet is on "${net.network}". Switch Varial to Test Net.`);
      else if (a !== arbiter) setStatus('Connected account is not the arbiter. Select the arbiter account in Varial.');
      else setStatus('Connected as the arbiter on Test Net. Ready to sign.');
    } catch (e) {
      setStatus(`Could not connect: ${(e as Error).message}. Is Varial installed and unlocked?`);
    } finally {
      setBusy(false);
    }
  }

  async function sign(id: string) {
    setBusy(true);
    try {
      setStatus(`Action ${id}: building a fresh resolution…`);
      const built = await prepareResolution(id);
      if (!built.ok || !built.tx) throw new Error(built.message);
      setStatus(`Action ${id}: approve the transaction in Varial…`);
      const signed = await signTransaction(built.tx.xdr, { networkPassphrase: TESTNET, address: arbiter });
      if (signed.error) throw new Error(String(signed.error.message ?? signed.error));
      setStatus(`Action ${id}: signed. Submitting…`);
      const res = await submitResolution(id, built.tx, signed.signedTxXdr);
      if (!res.ok) throw new Error(res.message);
      setDone((d) => ({ ...d, [id]: res.txHash ?? 'submitted' }));
      setStatus(`Action ${id}: ${res.message}`);
    } catch (e) {
      setStatus(`Action ${id} failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function simulate(id: string) {
    setBusy(true);
    const res = await simulateSignature(id, token);
    if (res.ok) setDone((d) => ({ ...d, [id]: res.txHash ?? 'submitted' }));
    setStatus(`Action ${id}: ${res.message}`);
    setBusy(false);
  }

  const failed = /failed|Could not|not the arbiter|Switch Varial/.test(status);
  return (
    <Card title="Arbiter signature" headingId="sign-heading" description="Parasol never sees the arbiter's key. Each resolution is signed in the wallet.">
      <dl className="ops-kv">
        <dt>Expected arbiter</dt>
        <dd>
          <code>{arbiter}</code>
        </dd>
        <dt>Connected</dt>
        <dd>
          <code>{address || '—'}</code>
        </dd>
      </dl>
      <div className="ops-toolbar" style={{ margin: 'var(--s-4) 0' }}>
        <Button variant="secondary" onClick={connect} busy={busy && !address}>
          Connect Varial
        </Button>
        {inMemory && (
          <Field label="Resolver token" hint="In-memory escrow: simulates the wallet signature.">
            {(p) => <Input {...p} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />}
          </Field>
        )}
      </div>
      <ul className="ops-list">
        {actionIds.map((id) => (
          <li key={id}>
            <strong>Action {id}</strong>
            {done[id] ? (
              <Badge tone="ok" glyph="check">
                Done · <code>{done[id]}</code>
              </Badge>
            ) : (
              <span className="ops-actions">
                <Button size="sm" onClick={() => sign(id)} disabled={busy || !ready}>
                  Sign and submit
                </Button>
                {inMemory && (
                  <Button size="sm" variant="secondary" onClick={() => simulate(id)} disabled={busy || !token}>
                    Simulate signature
                  </Button>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div style={{ marginTop: 'var(--s-4)' }} aria-live="polite">
        <Callout tone={failed ? 'danger' : 'info'} role="status" title="Status:">
          {status}
        </Callout>
      </div>
    </Card>
  );
}
