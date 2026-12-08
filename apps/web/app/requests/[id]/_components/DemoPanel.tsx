'use client';
// The guided steps of the interactive demo (D36), above a demo request's page. Test view only: the page mounts it
// only for a demo request in the test view, and every route it calls answers 404 anywhere else.
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../../components/Button';
import { Callout } from '../../../../components/Callout';
import { useWallet } from '../../../../components/wallet/WalletProvider';
import { explorerTx } from '../../../../lib/format';
import type { RequestDetailData } from './RequestDetail';

type Participants = { arbiter: string; buyer: string; backers: string[] };
type Done = { label: string; txs: string[] };
const POLL_MS = 4000;

/** Every transaction hash in a demo route's answer, wherever it sits. */
function txHashes(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => txHashes(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if ((k === 'txHash' || k === 'hash') && typeof x === 'string' && !out.includes(x)) out.push(x);
      else txHashes(x, out);
    }
  }
  return out;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function DemoPanel({ initial, participants }: { initial: RequestDetailData; participants: Participants }) {
  const wallet = useWallet();
  const id = initial.request.id;
  const key = `parasol-demo-${id}`;
  const [data, setData] = useState(initial);
  const [log, setLog] = useState<Done[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setLog(JSON.parse(sessionStorage.getItem(key) ?? '[]') as Done[]);
    } catch {
      /* a broken entry only loses the list of links */
    }
  }, [key]);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/requests/${id}`, { cache: 'no-store' });
    if (res.ok) setData((await res.json()) as RequestDetailData);
  }, [id]);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  const r = data.request;
  // The bid book shows addresses shortened, so compare shortened forms.
  const demoBuyer = short(r.buyer) === short(participants.buyer);
  const demoShort = participants.backers.map(short);
  const depositFunded = data.deposit.escrow !== null && data.deposit.escrow.status !== 'created';
  const demoBids = data.bids.filter((b) => demoShort.includes(b.backer)).length;
  const ownBid = (wallet.address !== '' && data.bids.some((b) => b.backer === short(wallet.address))) || data.bids.length > demoBids;
  const cleared = r.status !== 'open';
  const protection = data.protection;
  const settled = protection !== null && protection.status !== 'active' && protection.status !== 'disputed';

  const act = async (name: string, label: string, path: string, body?: unknown) => {
    setBusy(name);
    setError(null);
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}.`);
      const next = [...log, { label, txs: txHashes(json) }];
      sessionStorage.setItem(key, JSON.stringify(next));
      // Reload so the whole page (bid book, clearing, protection) shows the new on-chain state.
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const steps: { title: string; done: boolean; body: React.ReactNode }[] = demoBuyer
    ? [
        {
          title: 'The demo buyer listed this farm and funded its deposit',
          done: depositFunded,
          body: <p>An automated buyer did this for you, on chain. You play a backer.</p>,
        },
        {
          title: 'Place your bid',
          done: ownBid,
          body: (
            <p>
              Use <strong>Place a bid</strong> below: for example 50 USDC at 5.00 % a year. Your wallet signs; your capital goes to its own
              escrow. The two demo backers already bid 4.00 % and 6.48 %.
            </p>
          ),
        },
      ]
    : [
        {
          title: 'Sign your deposit',
          done: depositFunded,
          body: <p>Use <strong>Sign testnet deposit</strong> in the Buyer deposit section below. It holds the most you could pay, in its own escrow; the unused part comes back.</p>,
        },
        {
          title: 'Invite the demo backers',
          done: demoBids > 0,
          body: (
            <Button size="sm" busy={busy === 'backers'} disabled={!depositFunded || cleared || busy !== null}
              onClick={() => void act('backers', 'Demo backers bid', `/api/demo/requests/${id}/backers`)}>
              Invite demo backers
            </Button>
          ),
        },
      ];
  steps.push(
    {
      title: 'Close the auction now',
      done: cleared,
      body: (
        <>
          <p>In the real market the auction runs until its end date. Here you close it now: one clearing rate for everyone.</p>
          <Button size="sm" busy={busy === 'close'} disabled={cleared || !depositFunded || data.bids.length === 0 || busy !== null}
            onClick={() => void act('close', 'Auction closed', `/api/demo/requests/${id}/close`)}>
            Close the auction now
          </Button>
        </>
      ),
    },
    {
      title: 'Simulate the season',
      done: settled,
      body: (
        <>
          <p>
            The weather is <strong>simulated</strong> and marked so in the evidence. The payout or the return of capital is a real devnet
            transfer.
          </p>
          <div className="demo-panel__row">
            <Button size="sm" variant="danger" busy={busy === 'storm'} disabled={protection?.status !== 'active' || busy !== null}
              onClick={() => void act('storm', 'Storm: trigger met, payout to the buyer', `/api/demo/requests/${id}/weather`, { scenario: 'storm' })}>
              Simulate a storm
            </Button>
            <Button size="sm" variant="secondary" busy={busy === 'calm'} disabled={protection?.status !== 'active' || busy !== null}
              onClick={() => void act('calm', 'Calm season: capital and price to the backers', `/api/demo/requests/${id}/weather`, { scenario: 'calm' })}>
              Simulate a calm season
            </Button>
          </div>
        </>
      ),
    },
  );
  const current = steps.findIndex((s) => !s.done);

  return (
    <section className="ps-container demo-panel" aria-labelledby="demo-panel-title">
      <div className="demo-panel__head">
        <span className="demo-panel__badge">Demo · Test view</span>
        <h2 id="demo-panel-title">{demoBuyer ? 'You are the backer' : 'You are the buyer'}</h2>
        <p>
          The other side is played by automated demo participants. Escrows and transfers are real Solana devnet transactions; only the weather
          is simulated.
        </p>
      </div>
      <ol className="demo-panel__steps">
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? 'is-done' : i === current ? 'is-current' : ''}>
            <span className="demo-panel__mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
            <div>
              <h3>{s.title}{s.done ? <span className="sr-only"> (done)</span> : null}</h3>
              {i === current ? s.body : null}
            </div>
          </li>
        ))}
      </ol>
      {settled ? (
        <Callout tone="ok" title={protection!.status === 'triggered' ? 'The trigger was met: the buyer was paid' : 'Calm season: the backers earned the price'}>
          <Link href={`/protections/${id}`}>Open the protection and its settlement</Link>, or <Link href="/demo">try the other side</Link>.
        </Callout>
      ) : null}
      {error ? <Callout tone="danger" title="That did not work">{error}</Callout> : null}
      {log.length > 0 ? (
        <details className="demo-panel__log" open>
          <summary>On-chain evidence</summary>
          <ul>
            {log.map((d, i) => (
              <li key={i}>
                {d.label}
                {d.txs.length ? ': ' : ''}
                {d.txs.map((t, j) => (
                  <a key={t} href={explorerTx(t)} target="_blank" rel="noreferrer">
                    {j ? ', ' : ''}tx {short(t)}
                  </a>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="demo-panel__who">
        Demo · automated: buyer <code>{short(participants.buyer)}</code>, backers{' '}
        {participants.backers.map((b, i) => <code key={b}>{i ? ', ' : ''}{short(b)}</code>)}, arbiter <code>{short(participants.arbiter)}</code>.
      </p>
    </section>
  );
}
