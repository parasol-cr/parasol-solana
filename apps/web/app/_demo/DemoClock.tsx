'use client';
// The demo clock widget (D29, pending approval): a floating pill on every page of the test network when
// DEMO_CLOCK_ENABLED=1. On, the app's rule clock runs from a chosen past date so recorded events can be
// replayed; off, everything runs on real time. Renders nothing when the clock is unavailable.
import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { DEMO_CLOCK_OFF, fromServer, publishDemoClock, useDemoClock, type DemoClockClient } from './useDemoClock';
import './demo-clock.css';

const DAY = 86_400;

export const DEMO_PRESETS: readonly { label: string; iso: string }[] = [
  { label: 'Before Palisades season', iso: '2024-06-01T00:00:00Z' },
  { label: 'Palisades fire', iso: '2025-01-08T00:00:00Z' },
  { label: 'Nov 2024 storms', iso: '2024-11-01T00:00:00Z' },
  { label: 'Nicoya', iso: '2012-08-01T00:00:00Z' },
];

const TOKEN_KEY = 'parasol:operator-token';
const readToken = (): string => {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};
const saveToken = (t: string) => {
  try {
    sessionStorage.setItem(TOKEN_KEY, t);
  } catch {
    // storage blocked: the token is kept for this page only
  }
};

const toUnix = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const isoMinute = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 16);
export const demoLabel = (unix: number) => `${isoMinute(unix).replace('T', ' ')} UTC`;

/** One calendar month later, in UTC. */
function plusMonth(unix: number): number {
  const d = new Date(unix * 1000);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return Math.floor(d.getTime() / 1000);
}

export function DemoClock({ initial = DEMO_CLOCK_OFF }: { initial?: DemoClockClient }) {
  const clock = useDemoClock(initial);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000) + clock.offsetSeconds);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // On a real escrow, changing the shared clock needs the operator token (RESOLVER_TOKEN).
  const [token, setToken] = useState('');
  const [needsToken, setNeedsToken] = useState(false);
  useEffect(() => setToken(readToken()), []);

  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000) + clock.offsetSeconds);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [clock.offsetSeconds]);

  if (!clock.available) return null;

  async function send(body: { enabled: boolean; at?: number }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/demo-clock', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; needsToken?: boolean; available?: boolean; enabled?: boolean; now?: number } | null;
      if (json?.needsToken) setNeedsToken(true);
      if (!res.ok) throw new Error(json?.error ?? `The server answered ${res.status}.`);
      if (token) saveToken(token);
      publishDemoClock(fromServer(json));
      setDraft('');
      // Server-rendered pages read the rule clock when they load: reload so they show the new time.
      window.location.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const jump = (at: number) => void send({ enabled: true, at });

  function submitDate(e: FormEvent) {
    e.preventDefault();
    const at = toUnix(`${draft || isoMinute(now)}:00Z`);
    if (Number.isNaN(at)) {
      setError('Pick a valid date and time.');
      return;
    }
    jump(at);
  }

  return (
    <>
      {clock.enabled ? (
        <div className="dc-banner" role="status">
          <strong>REPLAY</strong> — demo clock: {demoLabel(now)}. Rule checks use this time; Stellar transactions keep real time.
        </div>
      ) : null}
      <aside className="dc" aria-label="Demo clock">
        {open ? (
          <div className="dc-panel">
            {needsToken || token ? (
              <label className="dc-label">
                Operator token
                <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" disabled={busy} />
              </label>
            ) : null}
            <label className="dc-switch">
              <input type="checkbox" role="switch" checked={clock.enabled} disabled={busy} onChange={(e) => void send({ enabled: e.target.checked })} />
              <span>{clock.enabled ? 'On: rule clock uses the demo date' : 'Off: real time'}</span>
            </label>
            {clock.enabled ? (
              <>
                <form className="dc-row" onSubmit={submitDate}>
                  <label className="dc-label">
                    Demo date (UTC)
                    <input type="datetime-local" value={draft || isoMinute(now)} onChange={(e) => setDraft(e.target.value)} disabled={busy} />
                  </label>
                  <Button type="submit" size="sm" busy={busy}>
                    Set
                  </Button>
                </form>
                <div className="dc-row" role="group" aria-label="Move the demo clock forward">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => jump(now + DAY)}>
                    +1 day
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => jump(now + 14 * DAY)}>
                    +14 days
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => jump(plusMonth(now))}>
                    +1 month
                  </Button>
                </div>
                <div className="dc-presets" role="group" aria-label="Replay presets">
                  {DEMO_PRESETS.map((p) => (
                    <Button key={p.iso} size="sm" variant="ghost" disabled={busy} onClick={() => jump(toUnix(p.iso))}>
                      {p.label} ({p.iso.slice(0, 10)})
                    </Button>
                  ))}
                </div>
                <p className="dc-note">Demo time keeps running from the point you pick and never goes past real time. New requests are tagged REPLAY.</p>
              </>
            ) : null}
            {error ? (
              <p className="dc-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
        <button type="button" className="dc-pill" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {clock.enabled ? (
            <Badge tone="warn" glyph="clock">
              REPLAY · {demoLabel(now)}
            </Badge>
          ) : (
            <Badge tone="neutral" glyph="clock">
              Demo clock · Off
            </Badge>
          )}
        </button>
      </aside>
    </>
  );
}
