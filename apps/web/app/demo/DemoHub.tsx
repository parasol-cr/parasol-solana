'use client';
// The demo hub (D36): connect, get test USDC, then choose a side. Buyer: a prefilled demo request in your name.
// Backer: the demo buyer lists a fresh request for you to back.
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { useWallet } from '../../components/wallet/WalletProvider';
import { TestFunds } from '../wallet/TestFunds';

const USDC = 1_000_000;

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}.`);
  return json;
}

/** The buyer route's request: a coffee farm in Tarrazú, Costa Rica; 100 USDC if 72 h rainfall reaches 400 mm. */
function farmRequest(buyer: string) {
  const now = Math.floor(Date.now() / 1000);
  const auctionEnd = now + 2 * 86_400;
  return {
    buyer,
    templateId: 'rain.rolling_max',
    lat: '9.660000',
    lon: '-84.020000',
    limit: String(100 * USDC),
    maxRateBps: 800,
    termStart: auctionEnd,
    termEnd: auctionEnd + 90 * 86_400,
    auctionEnd,
    exposure: { kind: 'farm', declaredValue: String(5_000 * USDC) },
    exposed: true,
    threshold: 4000,
    params: { windowHours: 72 },
    demo: true,
  };
}

export function DemoHub({ participants }: { participants: { arbiter: string; buyer: string; backers: string[] } }) {
  const wallet = useWallet();
  const router = useRouter();
  const [busy, setBusy] = useState<'buyer' | 'backer' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connected = Boolean(wallet.address);

  const start = async (side: 'buyer' | 'backer') => {
    setBusy(side);
    setError(null);
    try {
      if (side === 'buyer') {
        const { request } = await post<{ request: { id: string } }>('/api/requests', farmRequest(wallet.address));
        router.push(`/requests/${request.id}?demo=buyer`);
      } else {
        const { requestId } = await post<{ requestId: string }>('/api/demo/backer');
        router.push(`/requests/${requestId}?demo=backer`);
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="demo__steps">
      <section className="demo__step" aria-labelledby="demo-wallet">
        <span className="demo__n" aria-hidden="true">1</span>
        <div>
          <h2 id="demo-wallet">Connect a wallet on devnet</h2>
          <p>
            Phantom or Solflare, set to <strong>Devnet</strong> (Phantom: Settings → Developer Settings → Testnet Mode). Signing in moves no
            funds.
          </p>
          {connected ? (
            <p className="demo__ok">Connected: <code>{wallet.address}</code></p>
          ) : (
            <Button onClick={() => void wallet.connect()}>Connect wallet</Button>
          )}
          {wallet.status && !connected ? <p className="demo__note">{wallet.status}</p> : null}
        </div>
      </section>

      <section className="demo__step" aria-labelledby="demo-funds">
        <span className="demo__n" aria-hidden="true">2</span>
        <div>
          <h2 id="demo-funds">Get test USDC</h2>
          <p>One click, nothing to sign: Parasol mints 1,000 test USDC to your wallet.</p>
          {connected ? <TestFunds /> : <p className="demo__note">Connect your wallet first.</p>}
        </div>
      </section>

      <section className="demo__step" aria-labelledby="demo-side">
        <span className="demo__n" aria-hidden="true">3</span>
        <div>
          <h2 id="demo-side">Choose your side</h2>
          <div className="demo__sides">
            <article className="demo__side">
              <h3>Try it as a buyer</h3>
              <p>You protect a coffee farm in Tarrazú, Costa Rica: 100 USDC if 72-hour rainfall reaches 400 mm, at up to 8 % a year.</p>
              <ol>
                <li>Sign your deposit: it goes to its own escrow on chain.</li>
                <li>Two demo backers bid against each other.</li>
                <li>Close the auction: one rate for everyone.</li>
                <li>Simulate a storm and receive the payout, or a calm season.</li>
              </ol>
              <Button onClick={() => void start('buyer')} busy={busy === 'buyer'} disabled={!connected || busy !== null}>
                Start as a buyer
              </Button>
            </article>
            <article className="demo__side">
              <h3>Try it as a backer</h3>
              <p>A demo buyer lists the same farm. You bid against two demo backers at 4.00 % and 6.48 % a year.</p>
              <ol>
                <li>Bid capital at a yearly rate, for example 50 USDC at 5.00 %.</li>
                <li>Close the auction: see whether your bid got in, and at what rate.</li>
                <li>Simulate a calm season and earn the price, or a storm that pays the farmer.</li>
              </ol>
              <Button onClick={() => void start('backer')} busy={busy === 'backer'} disabled={!connected || busy !== null}>
                Start as a backer
              </Button>
            </article>
          </div>
          {error ? (
            <Callout tone="danger" title="That did not work">
              {error}
            </Callout>
          ) : null}
        </div>
      </section>

      <details className="demo__who">
        <summary>Who are the demo participants?</summary>
        <p>Automated wallets run by Parasol for this demo only. They act only on demo requests, which the commercial view never shows.</p>
        <ul>
          <li>Demo buyer: <code>{participants.buyer}</code></li>
          {participants.backers.map((b, i) => (
            <li key={b}>Demo backer {i + 1}: <code>{b}</code></li>
          ))}
          <li>Demo arbiter: <code>{participants.arbiter}</code></li>
        </ul>
      </details>
    </div>
  );
}
