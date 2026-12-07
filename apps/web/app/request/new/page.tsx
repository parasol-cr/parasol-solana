'use client';
// Request screen (SPEC §9 screen 2, E1-S1). The template question and basis-risk note are shown
// before the submit button; the buyer declares the exposure and confirms it (D24).
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../../components/Button';
import { Callout } from '../../../components/Callout';
import { Card } from '../../../components/Card';
import { Checkbox, Field, Fieldset, Input, Select } from '../../../components/Field';
import { Map } from '../../../components/Map';
import { useWallet } from '../../../components/wallet/WalletProvider';
import { OPEN_REQUEST_TEMPLATES, REQUEST_TEMPLATES, tenthsText, termsLine, type RequestTemplate } from '../../../lib/request-templates';
import { USDC_DECIMALS, parseScaled } from '../../../lib/units';
import { useIsTestView } from '../../../components/view/ViewMode';
import { useDemoClock } from '../../_demo/useDemoClock';
import './request.css';
import { isSolana } from '../../../lib/chain';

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

/** Threshold text as typed ("400.0", "7") → integer tenths in the template unit. */
const tenths = (value: string, field: string): number => {
  try {
    return Number(parseScaled(value, 1));
  } catch (e) {
    throw new Error(`${field}: ${(e as Error).message}`);
  }
};

const wholeNumber = (value: string, field: string): number => {
  if (!/^\d+$/.test(value.trim())) throw new Error(`${field} must be a whole number`);
  return Number(value.trim());
};

const defaultParamText = (t: RequestTemplate | undefined) => Object.fromEntries((t?.paramSpecs ?? []).map((p) => [p.name, String(p.default)]));

const isoDate = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const isoMinute = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 16);

type Created = { id: string; status: string; limit: string; depositEscrowId: string | null };

export default function NewRequestPage() {
  const now = Math.floor(Date.now() / 1000);
  const [templateId, setTemplateId] = useState('wildfire.perimeter');
  const [threshold, setThreshold] = useState('');
  const [paramText, setParamText] = useState<Record<string, string>>({});
  // The buyer is the signed-in wallet (wallet login in the header); the server checks it too.
  const wallet = useWallet();
  const [lat, setLat] = useState('34.0522');
  const [lon, setLon] = useState('-118.5000');
  const [limit, setLimit] = useState('100000');
  const [maxRatePercent, setMaxRatePercent] = useState('5'); // typed in percent; basis points in the API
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

  // Each template has its own fields and a typical exposure: farm for rain, business for quake (D24).
  function pickTemplate(id: string) {
    const t = REQUEST_TEMPLATES[id];
    setTemplateId(id);
    setThreshold(t?.threshold ? tenthsText(t.threshold.default) : '');
    setParamText(defaultParamText(t));
    if (t) setKind(t.defaultExposure);
  }

  // While the demo clock is on (D29), default dates start from demo time, as the server checks them.
  const clock = useDemoClock();
  const test = useIsTestView(); // test-network wording and the replay notice belong to the test view (D34)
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
    if (!wallet.ready) {
      setError('Connect your wallet first: the request is opened in its name.');
      return;
    }
    let body: unknown;
    try {
      body = {
        buyer: wallet.address,
        templateId,
        lat: lat.trim(),
        lon: lon.trim(),
        limit: usdc(limit, 'Payout amount'),
        maxRateBps: Number(parseScaled(maxRatePercent, 2)),
        // Every time on this form is UTC, so the 14-day waiting rule reads the same for everyone:
        // term dates are UTC midnight, the auction end is a UTC date and time.
        termStart: toUnix(`${termStart}T00:00:00Z`, 'Term start'),
        termEnd: toUnix(`${termEnd}T00:00:00Z`, 'Term end'),
        auctionEnd: toUnix(`${auctionEnd}:00Z`, 'Auction end'),
        exposure: { kind, declaredValue: usdc(declaredValue, 'Declared value') },
        exposed,
        ...(template?.threshold ? { threshold: tenths(threshold, template.threshold.label) } : {}),
        ...(template && template.paramSpecs.length > 0
          ? { params: Object.fromEntries(template.paramSpecs.map((p) => [p.name, wholeNumber(paramText[p.name] ?? '', p.label)])) }
          : {}),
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

  let chosenTerms = '';
  if (template?.threshold) {
    try {
      const params = Object.fromEntries(template.paramSpecs.map((p) => [p.name, wholeNumber(paramText[p.name] ?? '', p.label)]));
      chosenTerms = termsLine(template.id, params, tenths(threshold, template.threshold.label));
    } catch {
      chosenTerms = '';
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
          Choose what the trigger measures and where, the payout amount you want funded, and the highest yearly rate
          you will pay. Backers then bid in an open auction.
        </p>
      </header>

      <form onSubmit={submit} className="req__form">
        <Card title="What and where" eyebrow="1" headingId="req-where" className="req__card">
          <Field label="Template" hint="Each template answers one yes/no question from public data.">
            {(p) => (
              <Select {...p} value={templateId} onChange={(e) => pickTemplate(e.target.value)}>
                {OPEN_REQUEST_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {template && (template.threshold || template.paramSpecs.length > 0) && (
            <div className="ps-grid-2">
              {template.threshold && (
                <Field label={template.threshold.label} hint={template.threshold.hint}>
                  {(p) => (
                    <div className={template.threshold?.prefix ? 'req__affix req__affix--prefix' : 'req__affix'}>
                      {template.threshold?.prefix && (
                        <span aria-hidden="true" className="req__prefix">
                          {template.threshold.prefix}
                        </span>
                      )}
                      <Input {...p} value={threshold} onChange={(e) => setThreshold(e.target.value)} inputMode="decimal" required />
                      {template.threshold?.suffix && <span aria-hidden="true">{template.threshold.suffix}</span>}
                    </div>
                  )}
                </Field>
              )}
              {template.paramSpecs.map((spec) => (
                <Field key={spec.name} label={spec.label} hint={spec.hint}>
                  {(p) => (
                    <div className="req__affix">
                      <Input
                        {...p}
                        type="number"
                        min={spec.min}
                        max={spec.max}
                        step={1}
                        value={paramText[spec.name] ?? ''}
                        onChange={(e) => setParamText((cur) => ({ ...cur, [spec.name]: e.target.value }))}
                        required
                      />
                      <span aria-hidden="true">{spec.suffix}</span>
                    </div>
                  )}
                </Field>
              ))}
            </div>
          )}
          {template?.threshold?.note && <p className="ps-field__hint req__threshold-note">{template.threshold.note}</p>}

          <div className="req__buyer" aria-live="polite">
            <p className="ps-field__label">Buyer wallet</p>
            {wallet.ready ? (
              <p className="req__mono">{wallet.address}</p>
            ) : wallet.mode === 'dev' ? (
              <p className="ps-field__hint">Sign in with a simulated wallet in the header (in-memory escrow).</p>
            ) : (
              <p>
                <Button type="button" variant="secondary" onClick={() => void wallet.connect()} busy={wallet.busy}>
                  Connect wallet
                </Button>{' '}
                <span className="ps-field__hint">{isSolana() ? 'The request opens in the name of your connected wallet.' : 'The request opens in the name of your Varial wallet.'}</span>
              </p>
            )}
          </div>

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
            <Field label="Payout amount" hint={test ? 'The maximum gross amount you want the request to fund, in test USDC.' : 'The maximum gross amount you want the request to fund, in USDC.'}>
              {(p) => (
                <div className="req__affix">
                  <Input {...p} value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" required />
                  <span aria-hidden="true">USDC</span>
                </div>
              )}
            </Field>
            <Field label="Maximum rate" hint="Percent a year.">
              {(p) => (
                <div className="req__affix">
                  <Input {...p} type="number" min={0.01} max={100} step={0.01} value={maxRatePercent} onChange={(e) => setMaxRatePercent(e.target.value)} required />
                  <span aria-hidden="true">%</span>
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
          <Fieldset legend="Your exposure" hint="You declare the asset and its value. Nobody verifies it in this version, and the payout amount cannot exceed it.">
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
              <Field label="Declared value" hint={test ? 'In test USDC.' : 'In USDC.'}>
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
            {chosenTerms && (
              <p className="req__source">
                <strong>Your terms:</strong> {chosenTerms}
              </p>
            )}
            <p className="req__source">
              <strong>Data source:</strong> {template.source}
            </p>
            <Callout title="Basis risk.">{template.basisRisk}</Callout>
          </section>
        )}

        <div className="req__submit">
          {clock.enabled && test && (
            <Callout tone="warn" title="Replay.">
              The demo clock is on: this request is checked against demo time and will be tagged REPLAY.
            </Callout>
          )}
          <Button type="submit" size="lg" busy={busy} disabled={!wallet.ready}>
            {busy ? 'Submitting…' : 'Submit request'}
          </Button>
          <p className="ps-field__hint">
            {test
              ? 'Submitting locks no funds: you sign the testnet deposit on the next page. Test network, test USDC only. '
              : 'Submitting locks no funds: you sign the deposit on the next page. '}
            Parasol never holds your funds or keys.
          </p>
        </div>
      </form>

      {error && (
        <Callout tone="danger" role="alert" title="The request was not created." className="req__result">
          {error}
        </Callout>
      )}
      {created && (
        <Callout tone="ok" role="status" title={`Request #${created.id} is ${created.status}.`} className="req__result">
          Next, fund the deposit on the request page.
        </Callout>
      )}
    </main>
  );
}

