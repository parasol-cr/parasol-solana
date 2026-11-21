'use client';
// Open requests on the home screen (SPEC §9 screen 1, E7-S1): a map and the same items as a list,
// filterable by template. Reads GET /api/requests only.
// TODO(E1-S3): add cleared protections coloured by clearing rate, and best bid per request, once the
// bid book and clearing endpoints exist.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Address } from '../components/Address';
import { Badge, StatusPill, type Glyph, type Tone } from '../components/Badge';
import { ButtonLink, Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { EmptyState } from '../components/EmptyState';
import { Map, type MapMarker } from '../components/Map';
import { Money, Rate } from '../components/Money';
import { formatBps, formatDuration } from '../components/format';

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
};

const TEMPLATES: { id: string; label: string; tone: Tone; glyph: Glyph }[] = [
  { id: 'wildfire.perimeter', label: 'Wildfire', tone: 'warn', glyph: 'bolt' },
  { id: 'rain.rolling_max', label: 'Rain', tone: 'info', glyph: 'info' },
  { id: 'quake.magnitude_radius', label: 'Earthquake', tone: 'accent', glyph: 'alert' },
];
const templateOf = (id: string) => TEMPLATES.find((t) => t.id === id) ?? { id, label: id, tone: 'neutral' as Tone, glyph: 'dot' as Glyph };

const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

function timeLeft(auctionEnd: number, now: number): string {
  const s = auctionEnd - now;
  return s > 0 ? `${formatDuration(s)} left` : 'Auction ended';
}

export function OpenRequests() {
  const [requests, setRequests] = useState<OpenRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/requests', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as { requests?: OpenRequest[]; error?: string } | null;
      if (!res.ok || !json?.requests) throw new Error(json?.error ?? `The server answered ${res.status}.`);
      setRequests(json.requests);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const shown = useMemo(() => (requests ?? []).filter((r) => filter === 'all' || r.templateId === filter), [requests, filter]);

  const markers: MapMarker[] = useMemo(
    () =>
      shown.map((r) => {
        const t = templateOf(r.templateId);
        const left = timeLeft(r.auctionEnd, now);
        return {
          id: r.id,
          lat: Number(r.lat),
          lon: Number(r.lon),
          tone: t.tone,
          text: `${formatBps(r.maxRateBps)} · ${r.auctionEnd > now ? formatDuration(r.auctionEnd - now) : 'ended'}`,
          label: `${t.label} request ${r.id}: max rate ${formatBps(r.maxRateBps)} a year, ${left}`,
        };
      }),
    // `now` only changes the text every 30 s; markers are cheap to rebuild.
    [shown, now],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: requests?.length ?? 0 };
    for (const r of requests ?? []) c[r.templateId] = (c[r.templateId] ?? 0) + 1;
    return c;
  }, [requests]);

  return (
    <section aria-labelledby="open-requests" className="home-market">
      <div className="home-market__head">
        <div>
          <span className="ps-eyebrow">The market</span>
          <h2 id="open-requests">Open requests</h2>
          <p className="ps-muted">
            Buyers set a limit and the highest yearly rate they will pay. Backers bid; the auction clears at one public
            price.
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
        <div className="home-market__map">
          <Map markers={markers} selectedId={selected} onSelect={setSelected} ariaLabel="Map of open requests" />
        </div>

        <div className="home-market__list">
          {error ? (
            <Callout tone="danger" title="Could not load open requests." role="alert">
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
              title={requests.length === 0 ? 'No open requests yet' : 'No open requests for this template'}
              action={<ButtonLink href="/request/new">Request protection</ButtonLink>}
            >
              <p>When a buyer lists a protection, it appears here and on the map, with its limit, rate and time left.</p>
            </EmptyState>
          ) : (
            <ul className="home-list" aria-label={`${shown.length} open requests`}>
              {shown.map((r) => {
                const t = templateOf(r.templateId);
                const isSel = selected === r.id;
                return (
                  <li key={r.id} className={['home-item', isSel ? 'is-selected' : ''].join(' ')}>
                    <div className="home-item__top">
                      <Badge tone={t.tone} glyph={t.glyph}>
                        {t.label}
                      </Badge>
                      <StatusPill status={r.status} />
                    </div>
                    <h3 className="home-item__title">
                      <Link href={`/requests/${r.id}`}>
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
                      <span className="ps-muted">
                        {r.lat}, {r.lon}
                      </span>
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
        </div>
      </div>
    </section>
  );
}
