'use client';
// Request screen (SPEC §9 screen 2, E1-S1). The template question and basis-risk note are shown
// before the submit button; the buyer declares the exposure and confirms it (D24).
import { useState, type CSSProperties, type FormEvent } from 'react';
import { REQUEST_TEMPLATES } from '../../../lib/request-templates';
import { USDC_DECIMALS, parseScaled } from '../../../lib/units';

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

const label: CSSProperties = { display: 'block', marginTop: 12, fontWeight: 600 };
const input: CSSProperties = { display: 'block', marginTop: 4, padding: 6, width: '100%', boxSizing: 'border-box' };
const note: CSSProperties = { background: '#fff6e5', border: '1px solid #e0b060', padding: 12, borderRadius: 6 };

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

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '32px 16px' }}>
      <h1>Request protection</h1>
      <form onSubmit={submit}>
        <label style={label}>
          Template
          <select style={input} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {Object.values(REQUEST_TEMPLATES).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        {/* TODO(E0-S2): replace with the address of the connected Varial wallet, which signs the request. */}
        <label style={label}>
          Buyer wallet address (test network)
          <input style={input} value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="G…" required />
        </label>

        {/* A map picker comes with E7-S1; decimal degrees for now. */}
        <label style={label}>
          Latitude (degrees)
          <input style={input} value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" required />
        </label>
        <label style={label}>
          Longitude (degrees)
          <input style={input} value={lon} onChange={(e) => setLon(e.target.value)} inputMode="decimal" required />
        </label>

        <label style={label}>
          Limit (test USDC paid if the trigger fires)
          <input style={input} value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" required />
        </label>
        <label style={label}>
          Maximum rate (basis points a year; 100 bps = 1 %)
          <input style={input} type="number" min={1} max={10000} step={1} value={maxRateBps} onChange={(e) => setMaxRateBps(e.target.value)} required />
        </label>
        <label style={label}>
          Auction ends (UTC)
          <input style={input} type="datetime-local" value={auctionEnd} onChange={(e) => setAuctionEnd(e.target.value)} required />
        </label>
        <label style={label}>
          Term starts (UTC)
          <input style={input} type="date" value={termStart} onChange={(e) => setTermStart(e.target.value)} required />
        </label>
        <label style={label}>
          Term ends (UTC)
          <input style={input} type="date" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} required />
        </label>

        <fieldset style={{ marginTop: 16 }}>
          <legend>Your exposure</legend>
          <label style={label}>
            What is exposed
            <select style={input} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="home">Home</option>
              <option value="farm">Farm</option>
              <option value="business">Business</option>
            </select>
          </label>
          <label style={label}>
            Declared value (test USDC)
            <input style={input} value={declaredValue} onChange={(e) => setDeclaredValue(e.target.value)} inputMode="decimal" required />
          </label>
          <label style={{ ...label, fontWeight: 400 }}>
            <input type="checkbox" checked={exposed} onChange={(e) => setExposed(e.target.checked)} required /> I am exposed to this
            asset
          </label>
        </fieldset>

        {template && (
          <section style={{ marginTop: 16 }} aria-label="What this protection pays on">
            <h2 style={{ fontSize: 18 }}>The question</h2>
            <p>{template.question}</p>
            <p style={{ fontSize: 14, color: '#555' }}>Data source: {template.source}</p>
            <div style={note}>
              <strong>Basis risk.</strong> {template.basisRisk}
            </div>
          </section>
        )}

        {/* TODO(D21, E1-S3): this becomes "Sign and fund deposit" once the Varial wallet and deposit escrow land. */}
        <button type="submit" disabled={busy} style={{ marginTop: 16, padding: '8px 16px', fontWeight: 600 }}>
          {busy ? 'Submitting…' : 'Submit request'}
        </button>
      </form>

      {error && (
        <p role="alert" style={{ color: '#a00', marginTop: 16 }}>
          {error}
        </p>
      )}
      {created && (
        <p role="status" style={{ marginTop: 16 }}>
          Request #{created.id} is {created.status}. The deposit escrow is not created yet (coming with E1-S3).
        </p>
      )}
    </main>
  );
}
