'use client';
// "Get test funds" (E10-S5): the server prepares one transaction for the connected wallet; Varial signs it; the server
// submits it. Only the signed transaction leaves the wallet.
import { signTransaction } from '@stellar/varial-sdk';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { TESTNET_PASSPHRASE, useWallet } from '../../components/wallet/WalletProvider';
import { explorerName, isSolana } from '../../lib/chain';
import { explorerTx } from '../../lib/format';

type Balances = { xlm: string; usdc: string | null };
type Prepared = { xdr: string; funded: boolean; balances: Balances; steps: string[] };

async function call<T>(method: 'POST' | 'PUT', body?: unknown): Promise<T> {
  const res = await fetch('/api/wallet/test-funds', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}.`);
  return json;
}

const amount = (v: string | null) => (v === null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));

export function TestFunds() {
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ hash: string; balances: Balances } | null>(null);

  if (wallet.mode === 'dev') {
    return <p className="wal__note">This app runs on simulated wallets (in-memory escrow), so no test funds are needed here.</p>;
  }

  const getFunds = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      if (isSolana()) {
        // Solana devnet (D35): Parasol mints test USDC to the wallet and pays the fee; nothing to sign.
        setMessage('Minting test USDC to your wallet…');
        setDone(await call<{ hash: string; balances: Balances }>('POST'));
        setMessage(null);
        return;
      }
      setMessage('Preparing your transaction…');
      const prepared = await call<Prepared>('POST');
      setMessage(`Waiting for wallet signature. Approve in Varial: ${prepared.steps.join(', ')}.`);
      const signed = await signTransaction(prepared.xdr, { networkPassphrase: TESTNET_PASSPHRASE, address: wallet.address });
      if (signed.error) throw new Error(typeof signed.error === 'string' ? signed.error : 'Varial did not sign the transaction. Nothing was sent; you can try again.');
      setMessage('Submitting to the test network…');
      setDone(await call<{ hash: string; balances: Balances }>('PUT', { signedXdr: signed.signedTxXdr }));
      setMessage(null);
    } catch (e) {
      setMessage(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wal__funds">
      {wallet.ready && wallet.address ? (
        <Button size="lg" onClick={() => void getFunds()} busy={busy}>
          Get test funds
        </Button>
      ) : (
        <Button size="lg" onClick={() => void wallet.connect().catch(() => undefined)} busy={wallet.busy}>
          Connect wallet
        </Button>
      )}
      {wallet.ready && wallet.address ? (
        <p className="wal__note">
          {isSolana()
            ? 'Parasol sends 1,000 test USDC to your wallet on Solana Devnet and pays the fee. Nothing to sign, nothing locked in escrow.'
            : 'You sign one testnet transaction in Varial. It adds test USDC to your wallet and locks nothing in escrow.'}
        </p>
      ) : null}
      <p role="status" className="wal__status">
        {message ?? (wallet.ready ? '' : wallet.status)}
      </p>
      {error ? (
        <p role="alert" className="wal__error">
          {error}
        </p>
      ) : null}
      {done ? (
        <div className="wal__done">
          <p>
            <strong>Your wallet is ready.</strong> {amount(done.balances.usdc)} test USDC
            {isSolana() ? '. Parasol pays every Solana fee, so you need no SOL.' : ` and ${amount(done.balances.xlm)} test XLM.`}
          </p>
          <p>
            <a href={explorerTx(done.hash)} target="_blank" rel="noreferrer">
              See the transaction on {explorerName()}
            </a>
          </p>
        </div>
      ) : null}
    </div>
  );
}
