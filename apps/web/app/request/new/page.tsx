'use client';
// Request screen (SPEC §9 screen 2, E1-S1). The template question and basis-risk note are shown
// before the submit button; the buyer declares the exposure and confirms it (D24).
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../../components/Button';
import { Callout } from '../../../components/Callout';
import { Card } from '../../../components/Card';
import { Checkbox, Field, Fieldset, Input, Select } from '../../../components/Field';
import { Map } from '../../../components/Map';
import { REQUEST_TEMPLATES } from '../../../lib/request-templates';
import { USDC_DECIMALS, parseScaled } from '../../../lib/units';
import { useDemoClock } from '../../_demo/useDemoClock';
import './request.css';

const DAY = 86_400;

const toUnix = (value: string, field: string): number => {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new Error(`${field} is not a valid date`);
  return Math.floor(ms / 1000);
};

const usdc = (value: string, field: string): string => {
  try {
    return parseScaled(value, USDC_DECIMALS).toString();
  } catch (e) {
    throw new Error(`${field}: ${(e as Error).message}`);
  }
};

const isoDate = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const isoMinute = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 16);

type Created = { id: string; status: string; limit: string; depositEscrowId: string | null };

export default function NewRequestPage() {
  const now = Math.floor(Date.now() / 1000);
  const [templateId, setTemplateId] = useState('wildfire.perimeter');
  const [buyer, setBuyer] = useState('');
  const [lat, setLat] = useState('34.0522');
  const [lon, setLon] = useState('-118.5000');
  const [limit, setLimit] = useState('100000');
  const [maxRateBps, setMaxRateBps] = useState('500');
  const [auctionEnd, setAuctionEnd] = useState(isoMinute(now + 3 * DAY));
  const [termStart, setTermStart] = useState(isoDate(now + 18 * DAY));
  const [termEnd, setTermEnd] = useState(isoDate(now + 18 * DAY + 365 * DAY));
  const [kind, setKind] = useState('home');
  const [declaredValue, setDeclaredValue] = useState('');
  const [exposed, setExposed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [busy, setBusy] = useState(false);

  const template = REQUEST_TEMPLATES[templateId];

  // While the demo clock is on (D29), default dates start from demo time, as the server checks them.
  const clock = useDemoClock();
  useEffect(() => {
    if (!clock.enabled) return;
    const demoNow = Math.floor(Date.now() / 1000) + clock.offsetSeconds;
    setAuctionEnd(isoMinute(demoNow + 3 * DAY));
    setTermStart(isoDate(demoNow + 18 * DAY));
    setTermEnd(isoDate(demoNow + 18 * DAY + 365 * DAY));
  }, [clock.enabled, clock.offsetSeconds]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreated(null);
    let body: unknown;
    try {
      body = {
        buyer: buyer.trim(),
        templateId,
        lat: lat.trim(),
        lon: lon.trim(),
        limit: usdc(limit, 'Limit'),
        maxRateBps: Number(maxRateBps),
        // Every time on this form is UTC, so the 14-day waiting rule reads the same for everyone:
        // term dates are UTC midnight, the auction end is a UTC date and time.
        termStart: toUnix(`${termStart}T00:00:00Z`, 'Term start'),
        termEnd: toUnix(`${termEnd}T00:00:00Z`, 'Term end'),
        auctionEnd: toUnix(`${auctionEnd}:00Z`, 'Auction end'),
        exposure: { kind, declaredValue: usdc(declaredValue, 'Declared value') },
        exposed,
      };
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; request?: Created } | null;
      if (!res.ok || !json?.request) setError(json?.error ?? `The server answered ${res.status} without details. Please try again.`);
      else window.location.assign(`/requests/${json.request.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const latN = Number(lat);
  const lonN = Number(lon);
  const picked = lat.trim() && lon.trim() && Number.isFinite(latN) && Number.isFinite(lonN) ? { lat: latN, lon: lonN } : null;

  return (
    <main className="ps-container req">
      <header className="ps-page-head">
        <span className="ps-eyebrow">Step 1 of 3 · List</span>
        <h1>Request protection</h1>
        <p>
          Choose what the trigger measures and where, the limit you want paid if it fires, and the highest yearly rate
          you will pay. Backers then bid in an open auction.
        </p>
      </header>

      <form onSubmit={submit} className="req__form">
        <Card title="What and where" eyebrow="1" headingId="req-where" className="req__card">
          <Field label="Template" hint="Each template answers one yes/no question from public data.">
            {(p) => (
              <Select {...p} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {Object.values(REQUEST_TEMPLATES).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {/* TODO(E0-S2): replace with the address of the connected Varial wallet, which signs the request. */}
          <Field label="Buyer wallet address (test network)" hint="Your Stellar account, starting with G.">
            {(p) => (
              <Input {...p} className="req__mono" value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="G…" required autoComplete="off" spellCheck={false} />
            )}
          </Field>

          <div className="req__location">
            <p className="ps-field__label">Location</p>
            <p className="ps-field__hint">Click the map to place the point, or type decimal degrees below.</p>
            <div className="req__map">
              <Map
                ariaLabel="Map to pick the protected location"
                picked={picked}
                onPick={({ lat: la, lon: lo }) => {
                  setLat(la.toFixed(5));
                  setLon(lo.toFixed(5));
                }}
                center={picked ? [picked.lon, picked.lat] : undefined}
                zoom={picked ? 11 : 2}
              />
            </div>
            <div className="ps-grid-2">
              <Field label="Latitude (degrees)">
                {(p) => <Input {...p} value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" required />}
              </Field>
              <Field label="Longitude (degrees)">
                {(p) => <Input {...p} value={lon} onChange={(e) => setLon(e.target.value)} inputMode="decimal" required />}
              </Field>
            </div>
          </div>
        </Card>

        <Card title="Amount and auction" eyebrow="2" headingId="req-amount" className="req__card">
          <div className="ps-grid-2">
            <Field label="Limit" hint="Test USDC paid if the trigger fires.">
              {(p) => (
                <div className="req__affix">
                  <Input {...p} value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" required />
                  <span aria-hidden="true">USDC</span>
                </div>
              )}
            </Field>
            <Field label="Maximum rate" hint="Basis points a year; 100 bps = 1 %.">
              {(p) => (
                <div className="req__affix">
                  <Input {...p} type="number" min={1} max={10000} step={1} value={maxRateBps} onChange={(e) => setMaxRateBps(e.target.value)} required />
                  <span aria-hidden="true">bps</span>
                </div>
              )}
            </Field>
          </div>
          <div className="ps-grid-3">
            <Field label="Auction ends (UTC)">
              {(p) => <Input {...p} type="datetime-local" value={auctionEnd} onChange={(e) => setAuctionEnd(e.target.value)} required />}
            </Field>
            <Field label="Term starts (UTC)">
              {(p) => <Input {...p} type="date" value={termStart} onChange={(e) => setTermStart(e.target.value)} required />}
            </Field>
            <Field label="Term ends (UTC)">
              {(p) => <Input {...p} type="date" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} required />}
            </Field>
          </div>
          <p className="ps-field__hint">All times are UTC, so the waiting period reads the same for everyone.</p>
        </Card>

        <Card className="req__card" eyebrow="3">
          <Fieldset legend="Your exposure" hint="You declare the asset and its value. Nobody verifies it in this version, and the limit cannot exceed it.">
            <div className="ps-grid-2">
              <Field label="What is exposed">
                {(p) => (
                  <Select {...p} value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option value="home">Home</option>
                    <option value="farm">Farm</option>
                    <option value="business">Business</option>
                  </Select>
                )}
              </Field>
              <Field label="Declared value" hint="In test USDC.">
                {(p) => (
                  <div className="req__affix">
                    <Input {...p} value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} inputMode="decimal" required />
                    <span aria-hidden="true">USDC</span>
                  </div>
                )}
              </Field>
            </div>
            <Checkbox checked={exposed} onChange={(e) => setExposed(e.target.checked)} required label="I am exposed to this asset" />
          </Fieldset>
        </Card>

        {template && (
          <section className="req__question" aria-label="What this protection pays on">
            <span className="ps-eyebrow">Read before you submit</span>
            <h2>The question</h2>
            <p className="req__q">{template.question}</p>
            <p className="req__source">
              <strong>Data source:</strong> {template.source}
            </p>
            <Callout title="Basis risk.">{template.basisRisk}</Callout>
          </section>
        )}

        <div className="req__submit">
          {clock.enabled && (
            <Callout tone="warn" title="Replay.">
              The demo clock is on: this request is checked against demo time and will be tagged REPLAY.
            </Callout>
          )}
          {/* TODO(D21, E1-S3): this becomes "Sign and fund deposit" once the Varial wallet and deposit escrow land. */}
          <Button type="submit" size="lg" busy={busy}>
            {busy ? 'Submitting…' : 'Submit request'}
          </Button>
          <p className="ps-field__hint">Test network, test USDC only. Parasol never holds your funds or keys.</p>
        </div>
      </form>

      {error && (
        <Callout tone="danger" role="alert" title="The request was not created." className="req__result">
          {error}
        </Callout>
      )}
      {created && (
        <Callout tone="ok" role="status" title={`Request #${created.id} is ${created.status}.`} className="req__result">
          The deposit escrow is not created yet (coming with E1-S3).
        </Callout>
      )}
    </main>
  );
}

