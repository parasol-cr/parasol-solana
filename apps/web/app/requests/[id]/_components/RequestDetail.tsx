'use client';
// Request detail / bid (SPEC §9 screen 3): terms, exposure badge, bid book, countdown, buyer deposit
// (D21), bid form (E1-S2) and "Clear" once the auction is over (E1-S3). Every transaction a person
// signs is built right before signing, because unsigned XDRs expire within minutes.
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import type { UnsignedTx } from '@parasol/core';
import { USDC_DECIMALS, parseScaled } from '../../../../lib/units';
import { countdown, percent, usdc, utc } from './format';
import { useWallet } from './useWallet';

export type RequestDetailData = {
  request: {
    id: string;
    status: 'open' | 'cleared' | 'unfilled' | 'cancelled';
    buyer: string;
    templateId: string;
    lat: string;
    lon: string;
    limit: string;
    minFill: string;
    maxRateBps: number;
    termStart: number;
    termEnd: number;
    auctionEnd: number;
    exposure: { kind: string; declaredValue: string };
  };
  now: number;
  escrowAdapter: string;
  deposit: { required: string; escrow: { escrowId: string; amount: string; funded: string; status: string } | null };
  bids: { id: string; backer: string; capacity: string; rateBps: number; placedAt: number }[];
  nearbyActiveLimit: string;
  exposureBadge: string;
  clearing: { sha256: string; status: string } | null;
  protection: {
    filledLimit: string;
    clearingRateBps: number;
    price: string;
    status: string;
    shares: { bidId: string; backer: string; amount: string }[];
  } | null;
  arbiterActions: { id: string; purpose: string; status: string; escrowId: string }[];
};

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? '' : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? `The server answered ${res.status}.`);
  return json;
}

const card: CSSProperties = { border: '1px solid #ddd', borderRadius: 8, padding: 16, margin: '16px 0' };
const row: CSSProperties = { display: 'grid', gridTemplateColumns: '180px 1fr', gap: 4, margin: '4px 0' };
const FEE_NOTE = 'Trustless Work keeps 0.30 % of every amount it pays out; the receiving party bears it (D23).';

function useNow(serverNow: number): number {
  const [offset] = useState(() => serverNow - Math.floor(Date.now() / 1000));
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000) + offset), 1000);
    return () => clearInterval(t);
  }, [offset]);
  return now;
}

export function RequestDetail({ initial }: { initial: RequestDetailData }) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const wallet = useWallet(initial.escrowAdapter);
  const now = useNow(initial.now);
  const r = data.request;
  const base = `/api/requests/${r.id}`;

  const refresh = useCallback(async () => {
    const res = await fetch(base, { cache: 'no-store' });
    if (res.ok) setData((await res.json()) as RequestDetailData);
  }, [base]);

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(true);
    setMessage(`${label}…`);
    try {
      setMessage(await fn());
    } catch (e) {
      setMessage(`${label} failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const depositFunded = data.deposit.escrow?.status !== undefined && data.deposit.escrow.status !== 'created';
  const auctionOpen = r.status === 'open' && now < r.auctionEnd;
  const canClear = (r.status === 'open' && now >= r.auctionEnd) || data.clearing !== null;

  // ---- deposit ----
  const fundDeposit = () =>
    run('Funding the deposit', async () => {
      const { tx } = await post<{ tx: UnsignedTx }>(`${base}/deposit`, { from: wallet.address });
      setMessage('Approve the deposit in your wallet…');
      const signedXdr = await wallet.sign(tx);
      const res = await post<{ txHash: string }>(`${base}/deposit/confirm`, { tx, signedXdr });
      return `Deposit funded (tx ${res.txHash}). The auction is open for bids.`;
    });

  // ---- bid ----
  const [capacity, setCapacity] = useState('');
  const [rateBps, setRateBps] = useState('');
  const [unfundedBid, setUnfundedBid] = useState<string | null>(null);

  async function signBid(bidId: string, tx: UnsignedTx): Promise<string> {
    setMessage('Approve the bid escrow funding in your wallet…');
    const signedXdr = await wallet.sign(tx);
    const res = await post<{ txHash: string }>(`${base}/bids/${bidId}/confirm`, { tx, signedXdr });
    setUnfundedBid(null);
    return `Bid funded (tx ${res.txHash}); it is in the book.`;
  }

  function submitBid(e: FormEvent) {
    e.preventDefault();
    void run('Placing the bid', async () => {
      const cap = parseScaled(capacity, USDC_DECIMALS);
      const rate = Number(rateBps);
      const res = await post<{ bid: { id: string }; tx: UnsignedTx }>(`${base}/bids`, {
        backer: wallet.address,
        capacity: cap.toString(),
        rateBps: rate,
      });
      setUnfundedBid(res.bid.id);
      return signBid(res.bid.id, res.tx);
    });
  }

  const retryBid = (bidId: string) =>
    run('Signing the bid again', async () => {
      const { tx } = await post<{ tx: UnsignedTx }>(`${base}/bids/${bidId}/fund`);
      return signBid(bidId, tx);
    });

  // ---- clear ----
  const clearAuction = () =>
    run('Clearing', async () => {
      const res = await post<{ clearing: { sha256: string; result: { status: string } } }>(`${base}/clear`);
      return `Cleared: ${res.clearing.result.status}. SHA-256 ${res.clearing.sha256}.`;
    });

  const pending = data.arbiterActions.filter((a) => a.status === 'pending');

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px' }}>
      <h1>Request #{r.id}</h1>
      <p>
        <strong>{r.templateId}</strong> · status <strong>{r.status}</strong> ·{' '}
        <span style={{ padding: '2px 8px', borderRadius: 12, background: '#fff4d6', border: '1px solid #e6c766' }}>{data.exposureBadge}</span>
      </p>

      <section style={card} aria-labelledby="terms">
        <h2 id="terms">Terms</h2>
        <div style={row}><span>Location</span><span>{r.lat}, {r.lon}</span></div>
        <div style={row}><span>Limit</span><span>{usdc(r.limit)} (minimum fill {usdc(r.minFill)})</span></div>
        <div style={row}><span>Maximum rate</span><span>{r.maxRateBps} bps ({percent(r.maxRateBps)} a year)</span></div>
        <div style={row}><span>Term</span><span>{utc(r.termStart)} → {utc(r.termEnd)}</span></div>
        <div style={row}><span>Auction ends</span><span>{utc(r.auctionEnd)} · <strong>{countdown(r.auctionEnd - now)}</strong></span></div>
        <div style={row}><span>Exposed asset</span><span>{r.exposure.kind}, declared value {usdc(r.exposure.declaredValue)}</span></div>
        <div style={row}><span>Active protection within 100 m</span><span>{usdc(data.nearbyActiveLimit)}</span></div>
      </section>

      <section style={card} aria-labelledby="wallet">
        <h2 id="wallet">Wallet</h2>
        {wallet.mode === 'dev' ? (
          <label>
            Act as (dev signer, in-memory escrow){' '}
            <input value={wallet.address} onChange={(e) => wallet.setDevAddress(e.target.value)} placeholder="G…" size={60} />
          </label>
        ) : (
          <button type="button" onClick={() => void wallet.connect()} disabled={busy}>Connect Varial</button>
        )}
        <p>Connected: <code>{wallet.address || '—'}</code> · {wallet.status}</p>
      </section>

      <section style={card} aria-labelledby="deposit">
        <h2 id="deposit">Buyer deposit</h2>
        <p>
          The buyer locks {usdc(data.deposit.required)} (the price at the maximum rate) in their own escrow before bids open.
          At clearing it pays the price to the backers and the 5 % protocol fee; the rest comes back.
        </p>
        <p>Status: <strong>{data.deposit.escrow?.status ?? 'not created'}</strong></p>
        {!depositFunded && r.status === 'open' && wallet.address === r.buyer && now < r.auctionEnd && (
          <>
            <button type="button" onClick={() => void fundDeposit()} disabled={busy || !wallet.ready}>
              Sign and fund the deposit ({usdc(data.deposit.required)})
            </button>
            <p style={{ fontSize: 13 }}>{FEE_NOTE}</p>
          </>
        )}
        {!depositFunded && wallet.address !== r.buyer && <p>Waiting for the buyer to fund the deposit.</p>}
      </section>

      <section style={card} aria-labelledby="book">
        <h2 id="book">Bid book</h2>
        {data.bids.length === 0 ? (
          <p>No funded bids yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr><th align="left">Rate</th><th align="right">Capacity</th><th align="left">Backer</th><th align="left">Placed</th></tr>
            </thead>
            <tbody>
              {data.bids.map((b) => (
                <tr key={b.id}>
                  <td>{b.rateBps} bps ({percent(b.rateBps)})</td>
                  <td align="right">{usdc(b.capacity)}</td>
                  <td><code>{b.backer}</code></td>
                  <td>{utc(b.placedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {auctionOpen && depositFunded && (
        <section style={card} aria-labelledby="bid">
          <h2 id="bid">Place a bid</h2>
          <p>Your full capacity is locked in your own escrow when you bid; it comes back if your bid is not accepted.</p>
          <form onSubmit={submitBid} style={{ display: 'grid', gap: 8, maxWidth: 360 }}>
            <label>Capacity (USDC) <input value={capacity} onChange={(e) => setCapacity(e.target.value)} inputMode="decimal" required /></label>
            <label>Rate (bps a year, at most {r.maxRateBps}) <input value={rateBps} onChange={(e) => setRateBps(e.target.value)} inputMode="numeric" required /></label>
            <button type="submit" disabled={busy || !wallet.ready || wallet.address === r.buyer}>Sign and fund the bid</button>
          </form>
          <p style={{ fontSize: 13 }}>{FEE_NOTE}</p>
          {unfundedBid && (
            <button type="button" onClick={() => void retryBid(unfundedBid)} disabled={busy}>Sign bid #{unfundedBid} again</button>
          )}
        </section>
      )}

      {canClear && (
        <section style={card} aria-labelledby="clear">
          <h2 id="clear">Clearing</h2>
          {data.clearing ? (
            <p>
              Result: <strong>{data.clearing.status}</strong> · SHA-256 <code style={{ wordBreak: 'break-all' }}>{data.clearing.sha256}</code> ·{' '}
              <a href={`${base}/clearing`}>inputs and result (canonical JSON)</a>
            </p>
          ) : (
            <p>The auction is over. Anyone can clear it at one public price.</p>
          )}
          <button type="button" onClick={() => void clearAuction()} disabled={busy}>
            {data.clearing ? 'Retry escrow steps' : 'Clear'}
          </button>
          {data.protection && (
            <>
              <div style={row}><span>Filled limit</span><span>{usdc(data.protection.filledLimit)}</span></div>
              <div style={row}><span>Clearing rate</span><span>{data.protection.clearingRateBps} bps ({percent(data.protection.clearingRateBps)} a year)</span></div>
              <div style={row}><span>Price</span><span>{usdc(data.protection.price)}</span></div>
              <ul>
                {data.protection.shares.map((s) => (
                  <li key={s.bidId}><code>{s.backer}</code>: {usdc(s.amount)}</li>
                ))}
              </ul>
            </>
          )}
          {pending.length > 0 && (
            <p>Waiting for the arbiter to sign {pending.map((a) => a.purpose.replace('_', ' ')).join(', ')} on <a href="/ops/arbiter">/ops/arbiter</a>.</p>
          )}
        </section>
      )}

      <p role="status" aria-live="polite">{message}</p>
    </main>
  );
}
