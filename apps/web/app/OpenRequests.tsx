'use client';
// Open requests on the home screen (SPEC §9 screen 1, E7-S1): a price map and the same items as a list,
// filterable by template. The list reads GET /api/requests; the map reads GET /api/market, which adds cleared
// requests and colours every marker by its rate a year (clearing rate, or best funded bid while open) on the
// sequential amber scale. The legend's table view lists every marker as text. Requests created under the demo clock
// (`replay`, D29) are historical replays and are listed apart from the open requests.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Address } from '../components/Address';
import { Badge, StatusPill, type Glyph, type Tone } from '../components/Badge';
import { ButtonLink, Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { Map, type MapMarker } from '../components/Map';
import { Money, Rate } from '../components/Money';
import { formatBps, formatDuration } from '../components/format';
import { PriceLegend, type PricedRow } from '../components/charts/PriceLegend';
import { markerPrice } from '../lib/charts/price-scale';
import type { MarketPointJson } from '../lib/market-api';
import { marketItemHref } from '../lib/market-links';
import { placeName } from '../lib/places';
import { Place } from '../components/Place';
import { useViewMode } from '../components/view/ViewMode';
import { useRuleNow } from './_demo/useDemoClock';
import { TEST_NETWORK } from '../lib/chain';

/** The fields of GET /api/requests this screen reads. */
type OpenRequest = {
  id: string;
  status: string;
  buyer: string;
  templateId: string;
  lat: string;
  lon: string;
  limit: string;
  maxRateBps: number;
  auctionEnd: number;
  termStart: number;
  termEnd: number;
  exposure: { kind: string; declaredValue: string };
  replay: boolean;
  /** From the test view's sample market (D34). */
  sample?: boolean;
};

const TEMPLATES: { id: string; label: string; tone: Tone; glyph: Glyph }[] = [
  { id: 'wildfire.perimeter', label: 'Wildfire', tone: 'warn', glyph: 'bolt' },
  { id: 'rain.rolling_max', label: 'Rain', tone: 'info', glyph: 'info' },
];
const templateOf = (id: string) => TEMPLATES.find((t) => t.id === id) ?? { id, label: id, tone: 'neutral' as Tone, glyph: 'dot' as Glyph };

const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

function timeLeft(auctionEnd: number, now: number): string {
  const s = auctionEnd - now;
  return s > 0 ? `${formatDuration(s)} left` : 'Auction ended';
}

/** Link to the configured Tarrazú replay request (DEMO_RAIN_REPLAY_REQUEST_ID), or null when none is configured. */
function replayHref(id: string | undefined): string | null {
  return id && /^\d+$/.test(id) ? `/requests/${id}` : null;
}

export function OpenRequests({ replayRequestId }: { replayRequestId?: string } = {}) {
  const [requests, setRequests] = useState<OpenRequest[] | null>(null);
  const [market, setMarket] = useState<MarketPointJson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const now = useRuleNow(30_000); // demo time while the demo clock is on (D29)
  const { mode } = useViewMode(); // the test view adds the sample market (D34); reload when it changes
  const router = useRouter();

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/requests', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as { requests?: OpenRequest[]; error?: string } | null;
      if (!res.ok || !json?.requests) throw new Error(json?.error ?? `The server answered ${res.status}.`);
      setRequests(json.requests);
    } catch (e) {
      // fetch rejects with a TypeError when the server cannot be reached at all.
      setError(e instanceof TypeError ? 'The server could not be reached. Check your connection.' : (e as Error).message);
    }
    // The price map is an enhancement: if it fails, the map falls back to the open requests above.
    try {
      const res = await fetch('/api/market', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as { points?: MarketPointJson[] } | null;
      if (res.ok && json?.points) setMarket(json.points);
    } catch {
      setMarket(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, mode]);

  const replayLink = replayHref(replayRequestId);
  const live = useMemo(() => (requests ?? []).filter((r) => !r.replay), [requests]);
  const shown = useMemo(() => live.filter((r) => filter === 'all' || r.templateId === filter), [live, filter]);

  // Every request on the price map: open ones (best funded bid, or neutral) and cleared ones (clearing rate).
  const points = useMemo<MarketPointJson[]>(
    () =>
      (
        market ??
        (requests ?? []).map((r) => ({
          id: r.id, status: 'open' as const, templateId: r.templateId, lat: r.lat, lon: r.lon, limit: r.limit, maxRateBps: r.maxRateBps,
          auctionEnd: r.auctionEnd, exposureKind: r.exposure.kind, replay: r.replay, rateBps: null, fundedBids: 0,
        }))
      ).filter((p) => filter === 'all' || p.templateId === filter),
    [market, requests, filter],
  );
  const replays = useMemo(() => points.filter((p) => p.replay), [points]);

  const priced = useMemo<(PricedRow & { lat: number; lon: number; templateId: string; auctionEnd: number; replay: boolean })[]>(() => {
    return points
      .map((p) => ({
        id: p.id,
        status: p.status,
        rateBps: p.rateBps,
        lat: Number(p.lat),
        lon: Number(p.lon),
        templateId: p.templateId,
        auctionEnd: p.auctionEnd,
        replay: p.replay,
        label: `${templateOf(p.templateId).label}${p.replay ? ' replay' : ''} #${p.id}`,
        place: placeName(p.lat, p.lon) ?? `${p.lat}, ${p.lon}`,
        coords: `${p.lat}, ${p.lon}`,
      }));
  }, [points]);

  const markers: MapMarker[] = useMemo(
    () =>
      priced.map((p) => {
        const t = templateOf(p.templateId);
        const m = markerPrice(p);
        const left = p.status === 'open' ? `, ${timeLeft(p.auctionEnd, now)}` : '';
        const text =
          m.kind === 'cleared' ? `${formatBps(m.rateBps)} · cleared`
            : m.kind === 'best_bid' ? `best ${formatBps(m.rateBps)}`
            : `no bids · ${p.auctionEnd > now ? formatDuration(p.auctionEnd - now) : 'ended'}`;
        const what = `${t.label} ${p.replay ? 'replay' : 'request'} ${p.id}`;
        const label =
          m.kind === 'cleared' ? `${what}: cleared at ${formatBps(m.rateBps)} a year`
            : m.kind === 'best_bid' ? `${what}: open, best funded bid ${formatBps(m.rateBps)} a year${left}`
            : `${what}: open, no funded bids yet${left}`;
        return {
          id: p.id,
          lat: p.lat,
          lon: p.lon,
          tone: t.tone,
          text,
          label,
          className: `ps-marker--price${m.kind === 'no_bids' ? ' ps-marker--nobids' : ''}`,
          swatch: m.kind === 'no_bids' ? 'transparent' : `var(${m.bin.token})`,
          href: marketItemHref(p),
        };
      }),
    // `now` only changes the text every 30 s; markers are cheap to rebuild.
    [priced, now],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: live.length };
    for (const r of live) c[r.templateId] = (c[r.templateId] ?? 0) + 1;
    return c;
  }, [live]);

  const replayCta = replayLink ? (
    <ButtonLink href={replayLink} variant="secondary" size="sm">
      View the Tarrazú replay
    </ButtonLink>
  ) : null;

  return (
    <section aria-labelledby="open-requests" className="home-market" data-reveal>
      <div className="home-market__head">
        <div>
          <span className="ps-eyebrow">The market</span>
          <h2 id="open-requests">Open requests</h2>
          <p className="ps-muted">
            Buyers set a limit and the highest yearly rate they will pay. Backers bid; the auction clears at one public
            price.
          </p>
          <p>
            <Link href="/back">How to back a request</Link>
          </p>
        </div>
        <fieldset className="ps-segmented" aria-label="Filter by template">
          {[{ id: 'all', label: 'All' }, ...TEMPLATES].map((t) => (
            <label key={t.id}>
              <input type="radio" name="template-filter" value={t.id} checked={filter === t.id} onChange={() => setFilter(t.id)} />
              <span>
                {t.label}
                {requests ? <span className="home-count">{counts[t.id] ?? 0}</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="home-market__body">
        <div className="home-market__mapcol">
          <div className="home-market__map">
            <Map markers={markers} selectedId={selected} onSelect={setSelected} onNavigate={router.push} ariaLabel="Price map of requests, coloured by rate a year" fallbackAction={replayCta} />
          </div>
          <PriceLegend points={priced} />
        </div>

        <div className="home-market__list">
          {error ? (
            <Callout tone="danger" title="We couldn’t load the requests." role="alert">
              <p>{error}</p>
              <p style={{ marginTop: 'var(--s-3)' }}>
                <Button variant="secondary" size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              </p>
            </Callout>
          ) : requests === null ? (
            <p role="status" className="ps-muted">
              Loading open requests…
            </p>
          ) : shown.length === 0 ? (
            <EmptyState
              title={live.length === 0 ? 'No requests are open for bidding right now' : 'No open requests for this template'}
              action={
                <span className="home-empty__actions">
                  {replayLink ? <ButtonLink href={replayLink}>View the Tarrazú replay</ButtonLink> : null}
                  <ButtonLink href="/request/new" variant={replayLink ? 'secondary' : 'primary'}>
                    Request protection
                  </ButtonLink>
                </span>
              }
            >
              <p>
                {replayLink || replays.length > 0
                  ? 'Explore a historical replay to see how an auction clears.'
                  : 'When a buyer lists a protection, it appears here and on the map, with its limit, rate and time left.'}
              </p>
            </EmptyState>
          ) : (
            <ul className="home-list" aria-label={`${shown.length} open requests`}>
              {shown.map((r) => {
                const t = templateOf(r.templateId);
                const isSel = selected === r.id;
                return (
                  <li key={r.id} className={['home-item', 'ps-stretch-host', isSel ? 'is-selected' : ''].join(' ')}>
                    <div className="home-item__top">
                      <Badge tone={t.tone} glyph={t.glyph}>
                        {t.label}
                      </Badge>
                      <span className="home-item__pills">
                        {r.sample ? <Badge tone="neutral">Sample</Badge> : null}
                        <StatusPill status={r.status} />
                      </span>
                    </div>
                    <h3 className="home-item__title">
                      <Link href={`/requests/${r.id}`} className="ps-stretched">
                        {KIND[r.exposure.kind] ?? r.exposure.kind} protection #{r.id}
                      </Link>
                    </h3>
                    <dl className="home-item__facts">
                      <div>
                        <dt>Limit</dt>
                        <dd>
                          <Money value={r.limit} />
                        </dd>
                      </div>
                      <div>
                        <dt>Max rate</dt>
                        <dd>
                          <Rate bps={r.maxRateBps} suffix={null} />
                        </dd>
                      </div>
                      <div>
                        <dt>Auction</dt>
                        <dd>{timeLeft(r.auctionEnd, now)}</dd>
                      </div>
                    </dl>
                    <div className="home-item__meta">
                      <span>
                        Buyer <Address value={r.buyer} kind="account" />
                      </span>
                      <Place lat={r.lat} lon={r.lon} className="ps-muted" />
                    </div>
                    <div className="home-item__foot">
                      <StatusPill status="exposure_declared" />
                      <Button variant="ghost" size="sm" aria-pressed={isSel} onClick={() => setSelected(isSel ? null : r.id)}>
                        {isSel ? 'Shown on map' : 'Show on map'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {requests !== null && !error && (replays.length > 0 || replayLink) ? (
            <section className="home-replays" aria-labelledby="historical-replays">
              <h3 id="historical-replays">Historical replays</h3>
              <p className="ps-muted">
                {mode === 'test' ? `Past events run on the ${TEST_NETWORK} under a demo clock, against recorded public data.` : 'Past events, run against recorded public data.'} They show how an
                auction clears and settles.
              </p>
              {replays.length > 0 ? (
                <ul className="home-replays__list" aria-label={`${replays.length} historical replays`}>
                  {replays.map((p) => {
                    const t = templateOf(p.templateId);
                    return (
                      <li key={p.id} className="home-replay ps-stretch-host">
                        <Link href={marketItemHref(p)} className="ps-stretched">
                          {KIND[p.exposureKind] ?? p.exposureKind} protection #{p.id}
                        </Link>
                        <span className="home-replay__facts">
                          <Badge tone={t.tone} glyph={t.glyph}>
                            {t.label}
                          </Badge>
                          <StatusPill status={p.status} />
                          <span className="ps-muted">
                            {p.status === 'cleared' && p.rateBps !== null ? (
                              <>Cleared at {formatBps(p.rateBps)} a year</>
                            ) : p.rateBps !== null ? (
                              <>Best funded bid {formatBps(p.rateBps)} a year</>
                            ) : (
                              'No funded bids yet'
                            )}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {replayCta && shown.length > 0 ? <p className="home-replays__cta">{replayCta}</p> : null}
            </section>
          ) : null}
        </div>
      </div>
    </section>
  );
}
