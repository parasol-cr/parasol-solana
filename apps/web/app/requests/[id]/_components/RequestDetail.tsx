'use client';
// Request detail / bid (SPEC §9 screen 3): terms, exposure badge, bid book, countdown, buyer deposit
// (D21), bid form (E1-S2) and "Clear" once the auction is over (E1-S3). Every transaction a person
// signs is built right before signing, because unsigned XDRs expire within minutes.
//
// Layout: market header and key figures, the question with its data source and basis risk above the
// book, a depth ladder showing which bids would fill if the auction ended now, and a sticky ticket on
// the right for the one action that fits the current state (deposit, bid or clear).
import { Place } from '../../../../components/Place';
import { placeName } from '../../../../lib/places';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { clear as clearAuctionPreview, protectionPrice, templateInfo, type UnsignedTx } from '@parasol/core';
import { USDC_DECIMALS, formatScaled, parseScaled } from '../../../../lib/units';
import { termsLine } from '../../../../lib/request-templates';
import { Address } from '../../../../components/Address';
import { Badge, StatusPill, type Glyph, type Tone } from '../../../../components/Badge';
import { Button } from '../../../../components/Button';
import { Callout } from '../../../../components/Callout';
import { Card } from '../../../../components/Card';
import { Field, Input } from '../../../../components/Field';
import { Map } from '../../../../components/Map';
import { Money, Rate } from '../../../../components/Money';
import { Stat, StatGroup } from '../../../../components/Stat';
import { countdown, utc } from './format';
import { useIsTestView } from '../../../../components/view/ViewMode';
import { LifecycleActions } from './LifecycleActions';
import { useWallet } from './useWallet';
import { BidCurveChart } from '../../../../components/charts/BidCurveChart';
import { MarketVsHistory, type MarketRate } from '../../../../components/charts/MarketVsHistory';
import { buildBidCurve } from '../../../../lib/charts/bid-curve';
import type { HistoryView } from '../../../../lib/charts/history';
import './request.css';
import { CHAIN_NAME, isSolana } from '../../../../lib/chain';

export type RequestDetailData = {
  /** A sample request from the test view's sample market (D34): read-only, not on the Stellar network. */
  sample?: boolean;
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
    /** Template parameters and threshold, in the template's integer unit (SPEC §4). */
    params?: Record<string, number>;
    threshold?: number;
    /** Created while the demo clock was on (D29). */
    replay?: boolean;
    /** A request of the interactive demo in the test view (D36). */
    demo?: boolean;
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

/** The wallet did not return a signature (refused, locked or failed); nothing was sent. */
class SignatureError extends Error {}

// Stellar escrows (Trustless Work) keep a fee on every payout; the Parasol escrow program on Solana charges none.
const FEE_NOTE = isSolana() ? null : 'Trustless Work keeps 0.30 % of every amount it pays out; the receiving party bears it.';

const TEMPLATE_BADGE: Record<string, { label: string; tone: Tone; glyph: Glyph }> = {
  'wildfire.perimeter': { label: 'Wildfire', tone: 'warn', glyph: 'bolt' },
  'rain.rolling_max': { label: 'Rain', tone: 'info', glyph: 'info' },
  'quake.magnitude_radius': { label: 'Earthquake', tone: 'accent', glyph: 'alert' },
};
const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

function useNow(serverNow: number): number {
  const [offset] = useState(() => serverNow - Math.floor(Date.now() / 1000));
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000) + offset), 1000);
    return () => clearInterval(t);
  }, [offset]);
  return now;
}

function safeTemplate(id: string) {
  try {
    return templateInfo(id);
  } catch {
    return null;
  }
}

/** Integer percentage (0–100) of part over whole, rounded down. */
const pct = (part: bigint, whole: bigint) => (whole === 0n ? 0 : Number((part * 100n) / whole));

/** While the auction is open the book refreshes on its own; funded bids from other backers appear without a reload. */
const POLL_MS = 5_000;

export function RequestDetail({ initial, history = null, brief = null, realOpenId }: { initial: RequestDetailData; history?: HistoryView | null; brief?: ReactNode; realOpenId?: string }) {
  const sample = initial.sample === true;
  const testView = useIsTestView();
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const wallet = useWallet(initial.escrowAdapter);
  const now = useNow(initial.now);
  const r = data.request;
  const base = `/api/requests/${r.id}`;
  const info = safeTemplate(r.templateId);
  const tb = TEMPLATE_BADGE[r.templateId] ?? { label: r.templateId, tone: 'neutral' as Tone, glyph: 'dot' as Glyph };

  const refresh = useCallback(async () => {
    const res = await fetch(base, { cache: 'no-store' });
    if (res.ok) setData((await res.json()) as RequestDetailData);
  }, [base]);

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(true);
    setFailed(false);
    setMessage(`${label}…`);
    try {
      setMessage(await fn());
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof SignatureError ? e.message : `${label} failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  /** Asks the wallet to sign. The SDK does not tell a refusal apart from other wallet errors, so one message covers both. */
  async function walletSign(tx: UnsignedTx, what: string): Promise<string> {
    setMessage(`Waiting for wallet signature: approve ${what} in your wallet.`);
    let signedXdr: string;
    try {
      signedXdr = await wallet.sign(tx);
    } catch (e) {
      throw new SignatureError(`The wallet did not sign (${(e as Error).message.replace(/\.$/, '')}). Nothing was sent; you can try again.`);
    }
    setMessage('Signature received. Submitting the transaction…');
    return signedXdr;
  }

  const depositFunded = data.deposit.escrow?.status !== undefined && data.deposit.escrow.status !== 'created';
  const auctionOpen = r.status === 'open' && now < r.auctionEnd;
  const canClear = (r.status === 'open' && now >= r.auctionEnd) || data.clearing !== null;

  useEffect(() => {
    if (!auctionOpen) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [auctionOpen, refresh]);

  // ---- book: what would happen if the auction cleared now (same function as the server) ----
  const limit = BigInt(r.limit);
  const book = useMemo(() => {
    const bids = data.bids.map((b) => ({ id: BigInt(b.id), backer: b.backer, capacity: BigInt(b.capacity), rateBps: b.rateBps, placedAt: b.placedAt }));
    const total = bids.reduce((s, b) => s + b.capacity, 0n);
    const preview = bids.length
      ? clearAuctionPreview(
          { limit, minFill: BigInt(r.minFill), maxRateBps: r.maxRateBps, termStart: r.termStart, termEnd: r.termEnd, auctionEnd: r.auctionEnd },
          r.buyer,
          bids,
        )
      : null;
    const accepted = new globalThis.Map<string, bigint>();
    if (preview?.status === 'cleared') for (const s of preview.shares) accepted.set(s.bidId.toString(), s.amount);
    const sorted = [...data.bids].sort((a, b) => a.rateBps - b.rateBps || a.placedAt - b.placedAt);
    const maxCap = sorted.reduce((m, b) => (BigInt(b.capacity) > m ? BigInt(b.capacity) : m), 0n);
    // Once cleared, the accepted amounts come from the stored shares, not from the preview.
    if (data.protection) {
      accepted.clear();
      for (const s of data.protection.shares) accepted.set(s.bidId, BigInt(s.amount));
    }
    let cum = 0n;
    const rows = sorted.map((b) => {
      cum += BigInt(b.capacity);
      return { ...b, cumulative: cum, fill: accepted.get(b.id) ?? 0n, width: pct(BigInt(b.capacity), maxCap) };
    });
    return { total, preview, rows };
  }, [data.bids, data.protection, limit, r.minFill, r.maxRateBps, r.termStart, r.termEnd, r.auctionEnd, r.buyer]);
  // Settlement resolves every share escrow: a partial fill's unused capacity goes back to its backer then.
  const settled = data.protection?.status === 'triggered' || data.protection?.status === 'expired';
  const coverage = Math.min(100, pct(book.total, limit));

  // ---- live bid curve: stored shares once cleared, the core's preview while open ----
  const curve = useMemo(() => {
    const final = data.protection !== null || r.status !== 'open';
    const accepted = new globalThis.Map<string, bigint>();
    if (data.protection) for (const s of data.protection.shares) accepted.set(s.bidId, BigInt(s.amount));
    else if (!final && book.preview?.status === 'cleared') for (const s of book.preview.shares) accepted.set(s.bidId.toString(), s.amount);
    return buildBidCurve({
      bids: data.bids.map((b) => ({ id: b.id, capacity: BigInt(b.capacity), rateBps: b.rateBps, placedAt: b.placedAt })),
      limit,
      maxRateBps: r.maxRateBps,
      accepted,
      final,
    });
  }, [data.bids, data.protection, r.status, r.maxRateBps, limit, book.preview]);

  const marketRate: MarketRate = data.protection
    ? { bps: data.protection.clearingRateBps, kind: 'clearing' }
    : book.preview?.status === 'cleared'
      ? { bps: book.preview.clearingRateBps, kind: 'indicative' }
      : data.bids.length > 0
        ? { bps: Math.min(...data.bids.map((b) => b.rateBps)), kind: 'best_bid' }
        : null;

  // ---- deposit ----
  const fundDeposit = () =>
    run('Funding the testnet deposit', async () => {
      const { tx } = await post<{ tx: UnsignedTx }>(`${base}/deposit`, { from: wallet.address });
      const signedXdr = await walletSign(tx, 'the testnet deposit (it locks the deposit amount in escrow)');
      const res = await post<{ txHash: string }>(`${base}/deposit/confirm`, { tx, signedXdr });
      return `Deposit funded (tx ${res.txHash}). The auction is open for bids.`;
    });

  // ---- bid ----
  const [capacity, setCapacity] = useState('');
  const [ratePercent, setRatePercent] = useState(''); // typed in percent; basis points in the API
  const [unfundedBid, setUnfundedBid] = useState<string | null>(null);

  const bidPreview = useMemo(() => {
    try {
      const cap = parseScaled(capacity, USDC_DECIMALS);
      const rate = Number(parseScaled(ratePercent, 2));
      if (cap <= 0n || !Number.isInteger(rate) || rate <= 0 || rate > r.maxRateBps) return null;
      return { cap, rate, earn: protectionPrice(cap > limit ? limit : cap, rate, r.termStart, r.termEnd) };
    } catch {
      return null;
    }
  }, [capacity, ratePercent, r.maxRateBps, r.termStart, r.termEnd, limit]);

  async function signBid(bidId: string, tx: UnsignedTx): Promise<string> {
    const signedXdr = await walletSign(tx, 'the testnet bid (it locks the capital in your own escrow)');
    const res = await post<{ txHash: string }>(`${base}/bids/${bidId}/confirm`, { tx, signedXdr });
    setUnfundedBid(null);
    return `Bid funded (tx ${res.txHash}); it is in the book.`;
  }

  /** What a practice bid on a sample listing would get if the auction closed now (cheapest first; ties go to earlier bids). */
  function practiceResult(): string {
    if (!bidPreview) throw new Error('enter the capital and a rate up to the maximum');
    const ahead = data.bids.filter((b) => b.rateBps <= bidPreview.rate).reduce((sum, b) => sum + BigInt(b.capacity), 0n);
    const room = limit > ahead ? limit - ahead : 0n;
    const accepted = room < bidPreview.cap ? room : bidPreview.cap;
    const usdc = (v: bigint) => `${formatScaled(v, USDC_DECIMALS)} USDC`;
    if (accepted === 0n) return 'Practice bid: cheaper bids already fill the limit, so this one would not be accepted. Try a lower rate. Nothing was signed.';
    return `Practice bid: ${usdc(accepted)} of ${usdc(bidPreview.cap)} would be used if the auction filled with the bids so far. Nothing was signed.`;
  }

  function submitBid(e: FormEvent) {
    e.preventDefault();
    if (sample) {
      void run('Practice bid', () => Promise.resolve(practiceResult()));
      return;
    }
    void run('Placing the bid', async () => {
      const cap = parseScaled(capacity, USDC_DECIMALS);
      const rate = Number(parseScaled(ratePercent, 2));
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
      return `Auction result: ${res.clearing.result.status}.`;
    });

  const pending = data.arbiterActions.filter((a) => a.status === 'pending');
  const lat = Number(r.lat);
  const lon = Number(r.lon);
  const remaining = r.auctionEnd - now;

  // Lifecycle steps, in order; the first not-done step is the current one.
  const steps: { label: string; detail: string; done: boolean }[] = [
    { label: 'Listed', detail: 'Terms fixed by the buyer', done: true },
    { label: 'Buyer deposit', detail: depositFunded ? 'Funded in escrow' : 'Waiting for the buyer', done: depositFunded },
    { label: 'Bids', detail: `${data.bids.length} funded ${data.bids.length === 1 ? 'bid' : 'bids'}`, done: data.bids.length > 0 && !auctionOpen },
    { label: 'Clearing', detail: data.clearing ? data.clearing.status : auctionOpen ? `in ${countdown(remaining)}` : 'Ready to clear', done: data.clearing !== null },
    { label: 'Protection', detail: data.protection ? data.protection.status : 'After clearing', done: data.protection !== null },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <main className="ps-container rq">
      <Link href="/" className="rq-back">
        ← Market
      </Link>

      <header className="rq-head">
        <div className="rq-head__badges">
          <Badge tone={tb.tone} glyph={tb.glyph}>
            {tb.label}
          </Badge>
          <StatusPill status={r.status} />
          <StatusPill status="exposure_declared" label={data.exposureBadge} />
          {r.replay && testView ? (
            <Badge tone="warn" glyph="clock">
              REPLAY
            </Badge>
          ) : null}
          {r.replay && !testView ? <Badge tone="neutral">Historical case</Badge> : null}
          {sample ? <Badge tone="neutral">Sample</Badge> : null}
        </div>
        <h1 className="rq-head__title">
          {KIND[r.exposure.kind] ?? r.exposure.kind} protection <span className="rq-head__id">#{r.id}</span>
        </h1>
        <p className="rq-head__sub">
          {info?.title ?? 'Protection'} · <Place lat={r.lat} lon={r.lon} /> · buyer <Address value={r.buyer} kind="account" />
        </p>
      </header>

      <StatGroup label="Key figures" className="rq-stats">
        <Stat label="Requested limit" value={<Money value={r.limit} maxFraction={6} />} hint="gross payout if filled and triggered" />
        <Stat label="Max rate" value={<Rate bps={r.maxRateBps} suffix={null} />} hint="a year, set by the buyer" />
        <Stat
          label={data.protection ? 'Clearing rate' : 'Indicative rate'}
          value={
            data.protection ? (
              <Rate bps={data.protection.clearingRateBps} suffix={null} />
            ) : book.preview?.status === 'cleared' ? (
              <Rate bps={book.preview.clearingRateBps} suffix={null} />
            ) : (
              '—'
            )
          }
          hint={data.protection ? 'one rate for all accepted amounts' : book.preview?.status === 'cleared' ? 'if the auction cleared now' : 'not enough capacity yet'}
        />
        <Stat
          label={auctionOpen ? 'Auction ends in' : 'Auction'}
          value={<span className="rq-countdown">{auctionOpen ? countdown(remaining) : 'Ended'}</span>}
          hint={utc(r.auctionEnd)}
        />
      </StatGroup>

      <div className="rq-grid">
        <div className="rq-main">
          <Card title="The question" eyebrow="What decides the payout" headingId="question">
            <p className="rq-question">{info?.question ?? ''}</p>
            {termsLine(r.templateId, r.params ?? {}, r.threshold) ? (
              <p className="rq-source">
                <strong>Terms:</strong> {termsLine(r.templateId, r.params ?? {}, r.threshold)}
              </p>
            ) : null}
            {info ? (
              <p className="rq-source">
                <strong>Data source:</strong>{' '}
                <a href={info.source.url} target="_blank" rel="noreferrer">
                  {info.source.name}
                </a>{' '}
                · {info.source.publisher} · {info.source.licence}
              </p>
            ) : null}
            {info ? (
              <Callout tone="warn" title="Basis risk.">
                {info.basisRisk}
              </Callout>
            ) : null}
          </Card>

          <Card
            title="Bid book"
            eyebrow="Cheapest bids fill first"
            headingId="book"
            description={
              <>
                <strong>One rate for all accepted amounts.</strong> The last accepted bid sets the annual rate for all accepted amounts.
              </>
            }
          >
            <div className="rq-curve">
              {auctionOpen ? (
                <p className="pc-live">
                  <span className="pc-live__dot" aria-hidden="true" /> Live: refreshes every {POLL_MS / 1000} s while the auction is open
                </p>
              ) : null}
              <BidCurveChart curve={curve} idPrefix={`bc${r.id}`} settled={settled} />
            </div>
            <div className="rq-coverage">
              <div className="rq-coverage__bar" aria-hidden="true">
                <span style={{ width: `${coverage}%` }} />
              </div>
              <p className="rq-coverage__text">
                <Money value={book.total.toString()} maxFraction={0} /> of <Money value={r.limit} maxFraction={0} /> backed ·{' '}
                <strong>{coverage} %</strong>
              </p>
            </div>
            {data.bids.length === 0 ? (
              <p className="rq-muted">No funded bids yet. The first backer sets the pace.</p>
            ) : (
              <div className="rq-table-wrap">
                <table className="rq-book">
                  <thead>
                    <tr>
                      <th scope="col">Rate</th>
                      <th scope="col" className="rq-num">
                        Capacity
                      </th>
                      <th scope="col" className="rq-num rq-hide-sm">
                        Cumulative
                      </th>
                      <th scope="col">Backer</th>
                      <th scope="col">{data.protection ? 'Result' : 'If cleared now'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {book.rows.map((b) => (
                      <tr key={b.id} className={b.fill > 0n ? 'is-in' : 'is-out'}>
                        <td>
                          <span className="ps-cell-label">Rate</span>
                          <Rate bps={b.rateBps} suffix={null} />
                        </td>
                        <td className="rq-num rq-depth">
                          <span className="ps-cell-label">Capacity</span>
                          <Money value={b.capacity} maxFraction={0} />
                          <span className="rq-depth__bar" style={{ width: `${b.width}%` }} aria-hidden="true" />
                        </td>
                        <td className="rq-num rq-hide-sm">
                          <span className="ps-cell-label">Cumulative</span>
                          <Money value={b.cumulative.toString()} maxFraction={0} unit={null} />
                        </td>
                        <td>
                          <span className="ps-cell-label">Backer</span>
                          <Address value={b.backer} kind="account" />
                        </td>
                        <td>
                          {b.fill > 0n && b.fill === BigInt(b.capacity) ? (
                            <Badge tone="ok" glyph="check">
                              Filled
                            </Badge>
                          ) : b.fill > 0n ? (
                            <>
                              <Badge tone="ok" glyph="check">
                                Partly filled
                              </Badge>
                              <span className="rq-fill">
                                <Money value={b.fill.toString()} maxFraction={6} unit={null} /> of <Money value={b.capacity} maxFraction={6} />{' '}
                                {data.protection ? 'accepted' : 'would be accepted'} ·{' '}
                                <Money value={(BigInt(b.capacity) - b.fill).toString()} maxFraction={6} unit={null} />{' '}
                                {!data.protection
                                  ? 'would stay locked until settlement'
                                  : settled
                                    ? 'went back to the backer at settlement'
                                    : 'remain locked until settlement'}
                              </span>
                            </>
                          ) : book.preview?.status === 'cleared' ? (
                            <Badge tone="neutral" glyph="arrow">
                              Refunded
                            </Badge>
                          ) : (
                            <Badge tone="warn" glyph="clock">
                              Waiting for more capacity
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Market price vs history"
            eyebrow="What the market asks, next to the public record"
            headingId="price-history"
            description="Both in % a year: the rate backers ask, and how often the trigger happened in the stored data the risk brief reads."
          >
            <MarketVsHistory market={marketRate} history={history} />
          </Card>

          {brief}

          <Card title="Where" eyebrow="Trigger circle" headingId="where">
            <div className="rq-map">
              <Map
                markers={[{ id: r.id, lat, lon, text: tb.label, label: `${tb.label} protection #${r.id} at ${r.lat}, ${r.lon}`, tone: tb.tone }]}
                center={[lon, lat]}
                zoom={11}
                ariaLabel={`Map of the protected point at ${r.lat}, ${r.lon}`}
              />
            </div>
            <dl className="rq-terms">
              <div>
                <dt>Point</dt>
                <dd>
                  {placeName(r.lat, r.lon) ? (
                    <>
                      {placeName(r.lat, r.lon)} <span className="ps-muted">· {r.lat}, {r.lon}</span>
                    </>
                  ) : (
                    <>
                      {r.lat}, {r.lon}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>Term</dt>
                <dd>
                  {utc(r.termStart)} → {utc(r.termEnd)}
                </dd>
              </div>
              <div>
                <dt>Minimum fill</dt>
                <dd>
                  <Money value={r.minFill} maxFraction={0} />
                </dd>
              </div>
              <div>
                <dt>Exposed asset</dt>
                <dd>
                  {KIND[r.exposure.kind] ?? r.exposure.kind}, declared <Money value={r.exposure.declaredValue} maxFraction={0} />
                </dd>
              </div>
              <div>
                <dt>Active protection within 100 m</dt>
                <dd>
                  <Money value={data.nearbyActiveLimit} maxFraction={0} />
                </dd>
              </div>
            </dl>
          </Card>
        </div>

        <aside className="rq-aside" aria-label="Actions">
          <section className="ps-card rq-ticket" aria-labelledby="ticket">
            <ol className="rq-steps" aria-label="Progress">
              {steps.map((s, i) => (
                <li key={s.label} className={s.done ? 'is-done' : i === current ? 'is-current' : ''}>
                  <span className="rq-steps__dot" aria-hidden="true" />
                  <span className="rq-steps__label">{s.label}</span>
                  <span className="rq-steps__detail">{s.detail}</span>
                </li>
              ))}
            </ol>

            {sample ? (
              <Callout tone="info" title="Sample listing.">
                This request is part of the test view's sample market: it shows how the app looks with real activity. It is
                not on the {CHAIN_NAME} network, so a bid here is practice: it signs nothing and locks nothing.{' '}
                {realOpenId ? (
                  <Link href={`/requests/${realOpenId}`}>Place a real bid on request #{realOpenId}</Link>
                ) : (
                  <>
                    No real auction is open right now: <Link href="/request/new">open a real request</Link> to try the full flow.
                  </>
                )}
              </Callout>
            ) : (
            <div className="rq-wallet">
              {wallet.mode === 'dev' ? (
                <Field label="Act as" hint="Dev signer for the in-memory escrow: paste a G… address.">
                  {(p) => <Input {...p} value={wallet.address} onChange={(e) => wallet.setDevAddress(e.target.value)} placeholder="G…" spellCheck={false} />}
                </Field>
              ) : wallet.ready ? null : (
                <Button variant="secondary" onClick={() => void wallet.connect()} disabled={busy}>
                  Connect wallet
                </Button>
              )}
              <p className="rq-wallet__status">
                {wallet.address ? <Address value={wallet.address} kind="account" /> : 'No wallet'} · {wallet.status}
              </p>
            </div>
            )}

            {auctionOpen && depositFunded ? (
              <form onSubmit={submitBid} className="rq-form">
                <h2 id="ticket" className="rq-ticket__title">
                  {sample ? 'Practice a bid' : 'Back this protection'}
                </h2>
                <Field label="Capital to lock" hint="Test USDC locked in your own escrow when you sign. If not accepted, it comes back at clearing; if only partly accepted, the rest stays locked until settlement.">
                  {(p) => (
                    <div className="rq-affix">
                      <Input {...p} value={capacity} onChange={(e) => setCapacity(e.target.value)} inputMode="decimal" placeholder="10000" required />
                      <span>USDC</span>
                    </div>
                  )}
                </Field>
                <Field label="Annual rate requested" hint={`Percent a year, at most ${formatScaled(BigInt(r.maxRateBps), 2)} %.`}>
                  {(p) => (
                    <div className="rq-affix">
                      <Input {...p} value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} inputMode="decimal" placeholder={formatScaled(BigInt(r.maxRateBps), 2)} required />
                      <span>%</span>
                    </div>
                  )}
                </Field>
                <div className="rq-chips" role="group" aria-label="Quick rates">
                  {[r.maxRateBps, book.preview?.status === 'cleared' ? book.preview.clearingRateBps : null]
                    .filter((v, i, a): v is number => v !== null && a.indexOf(v) === i)
                    .map((v) => (
                      <button key={v} type="button" className="rq-chip" onClick={() => setRatePercent(formatScaled(BigInt(v), 2))}>
                        {v === r.maxRateBps ? 'Max' : 'Indicative'} · <Rate bps={v} suffix={null} />
                      </button>
                    ))}
                </div>
                <div className="rq-quote" aria-live="polite">
                  {bidPreview ? (
                    <>
                      <span>You earn at least</span>
                      <strong>
                        <Money value={bidPreview.earn.toString()} />
                      </strong>
                      <span className="rq-muted">over the term if accepted, before fees. If the trigger fires, your accepted share pays the buyer.</span>
                    </>
                  ) : (
                    <span className="rq-muted">Enter the capital and an annual rate to see what you earn.</span>
                  )}
                </div>
                {bidPreview ? (
                  <dl className="rq-lock" aria-label="What you sign">
                    <div>
                      <dt>Capital to lock</dt>
                      <dd>
                        <Money value={bidPreview.cap.toString()} maxFraction={6} />
                      </dd>
                    </div>
                    <div>
                      <dt>Annual rate requested</dt>
                      <dd>
                        <Rate bps={bidPreview.rate} />
                      </dd>
                    </div>
                  </dl>
                ) : null}
                <Button type="submit" size="lg" busy={busy} disabled={!sample && (!wallet.ready || wallet.address === r.buyer)}>
                  {sample ? 'Try this bid' : 'Sign testnet bid'}
                </Button>
                <p className="rq-small">{sample ? 'Practice only: nothing is signed and no funds are locked.' : 'Review the amount your wallet will lock before you sign.'}</p>
                {!sample && wallet.address === r.buyer ? <p className="rq-small">The buyer cannot back their own request.</p> : null}
                {unfundedBid && (
                  <Button variant="secondary" onClick={() => void retryBid(unfundedBid)} disabled={busy}>
                    Sign bid #{unfundedBid} again
                  </Button>
                )}
                {FEE_NOTE ? <p className="rq-small">{FEE_NOTE}</p> : null}
              </form>
            ) : null}

            {sample ? null : (
            <>

            {!depositFunded && r.status === 'open' ? (
              <div className="rq-form">
                <h2 id="ticket" className="rq-ticket__title">
                  Buyer deposit
                </h2>
                <p>
                  The buyer locks <Money value={data.deposit.required} /> (the price at the maximum rate) before bids open. At clearing it pays the
                  price to the backers and the 5 % protocol fee; the rest comes back.
                </p>
                {wallet.address === r.buyer && auctionOpen ? (
                  <>
                    <dl className="rq-lock" aria-label="What you sign">
                      <div>
                        <dt>Test USDC to lock</dt>
                        <dd>
                          <Money value={data.deposit.required} maxFraction={6} />
                        </dd>
                      </div>
                    </dl>
                    <Button size="lg" onClick={() => void fundDeposit()} busy={busy} disabled={!wallet.ready}>
                      Sign testnet deposit
                    </Button>
                    <p className="rq-small">Review the amount your wallet will lock before you sign.</p>
                    {FEE_NOTE ? <p className="rq-small">{FEE_NOTE}</p> : null}
                  </>
                ) : (
                  <Callout tone="info" title="Waiting for the buyer.">
                    Bids open once the deposit is funded.
                  </Callout>
                )}
              </div>
            ) : null}

            {canClear ? (
              <div className="rq-form">
                <h2 id="ticket" className="rq-ticket__title">
                  Clearing
                </h2>
                {data.clearing ? (
                  <p className="rq-small">
                    Result <strong>{data.clearing.status}</strong> · <a href={`/verify?request=${data.request.id}`}>verify it in your browser</a> ·{' '}
                    <a href={`${base}/clearing`}>published data</a>
                  </p>
                ) : (
                  <p>The auction is over. Anyone can clear it; the last accepted bid sets one rate for all accepted amounts.</p>
                )}
                {data.clearing ? (
                  <details className="ps-verify">
                    <summary>Result fingerprint</summary>
                    <code className="rq-hash">{data.clearing.sha256}</code>
                  </details>
                ) : null}
                {data.protection ? (
                  <StatGroup label="Clearing result" className="rq-stats rq-stats--compact">
                    <Stat label="Filled limit" value={<Money value={data.protection.filledLimit} maxFraction={6} />} />
                    <Stat label="Clearing rate" value={<Rate bps={data.protection.clearingRateBps} suffix={null} />} hint="a year" />
                    <Stat label="Price set at auction" value={<Money value={data.protection.price} maxFraction={6} />} hint="for the term" />
                  </StatGroup>
                ) : null}
                {/* Retrying escrow steps is an operator tool: it stays in the test view (D34). */}
                {data.clearing && !testView ? null : (
                  <Button variant={data.clearing ? 'secondary' : 'primary'} size="lg" onClick={() => void clearAuction()} busy={busy}>
                    {data.clearing ? 'Retry escrow steps' : 'Clear the auction'}
                  </Button>
                )}
                {data.protection ? (
                  <Link className="rq-link" href={`/protections/${r.id}`}>
                    Open the protection →
                  </Link>
                ) : null}
                {pending.length > 0 && (
                  <p className="rq-small">
                    Waiting for the arbiter to sign {pending.map((a) => a.purpose.replace('_', ' ')).join(', ')}
                    {testView ? (
                      <>
                        {' '}
                        on <Link href="/ops/arbiter">the arbiter panel</Link>
                      </>
                    ) : null}
                    .
                  </p>
                )}
              </div>
            ) : null}

            <LifecycleActions
              base={base}
              status={r.status}
              buyer={r.buyer}
              auctionOpen={auctionOpen}
              cleared={data.clearing !== null}
              bids={data.bids}
              depositFunded={data.deposit.escrow !== null && data.deposit.escrow.status !== 'created'}
              walletAddress={wallet.address}
              busy={busy}
              run={run}
            />
            </>
            )}
            {message ? (
              <Callout tone={failed ? 'danger' : busy ? 'info' : 'ok'} role="status">
                <span style={{ overflowWrap: 'anywhere' }}>{message}</span>
              </Callout>
            ) : (
              <p role="status" aria-live="polite" className="sr-only" />
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
