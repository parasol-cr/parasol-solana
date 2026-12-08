'use client';
// SOL-H03: verify a published clearing in this browser. The server only supplies the published data
// (`GET /api/requests/:id/clearing`); every verdict below is computed here, with Web Crypto and the same
// deterministic engine (@parasol/core/verify) the server runs.
import { verifyClearing, type CheckKey, type PublishedClearing, type Verification } from '@parasol/core/verify';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { Money, Rate } from '../../components/Money';

async function webSha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const LABEL: Record<CheckKey, string> = {
  commitment: 'Fingerprint matches the published inputs and result',
  status: 'Outcome of the auction (cleared or unfilled)',
  rate: 'Clearing rate',
  accepted: 'Accepted bids',
  partial: 'Partial fill and unused capacity',
  filled: 'Filled limit',
  price: 'Price',
  allocation: 'Collateral allocation: deposit split and refunds',
  rules: 'Auction rules hold (no cheaper bid left out, one marginal bid at most)',
};
const MATH: CheckKey[] = ['status', 'rate', 'accepted', 'partial', 'filled', 'price', 'allocation', 'rules'];

type Tamper = 'bid' | 'rate';

/** A copy of the published data with one value changed, to show that verification then fails. */
function tampered(text: string, how: Tamper): string {
  const data = JSON.parse(text) as { inputs: { bids: { rateBps: number }[] }; result: { clearingRateBps?: number } };
  if (how === 'bid' && data.inputs.bids.length > 0) data.inputs.bids[0]!.rateBps = Math.max(1, data.inputs.bids[0]!.rateBps - 1);
  if (how === 'rate' && typeof data.result.clearingRateBps === 'number') data.result.clearingRateBps += 1;
  return JSON.stringify(data, null, 2);
}

function Mark({ ok }: { ok: boolean }) {
  return ok ? <Badge tone="ok" glyph="check">Pass</Badge> : <Badge tone="danger" glyph="x">Fail</Badge>;
}

/** The recomputed value next to a check: money and rates in the site's formats, rule failures as text. */
function Detail({ k, detail, recomputed }: { k: CheckKey; detail?: string; recomputed: unknown }) {
  const r = (recomputed ?? {}) as { clearingRateBps?: number; filledLimit?: string; price?: string; shares?: unknown[] };
  if (k === 'rate' && typeof r.clearingRateBps === 'number') return <span className="vf__detail"><Rate bps={r.clearingRateBps} /></span>;
  if ((k === 'filled' || k === 'price') && typeof r[k === 'filled' ? 'filledLimit' : 'price'] === 'string')
    return <span className="vf__detail"><Money value={BigInt(r[k === 'filled' ? 'filledLimit' : 'price']!)} maxFraction={6} /></span>;
  if (k === 'accepted' && Array.isArray(r.shares)) return <span className="vf__detail">{r.shares.length}</span>;
  if (k === 'rules' || k === 'status') return detail ? <span className="vf__detail">{detail}</span> : null;
  return null;
}

export function Verifier({ initialId }: { initialId: string }) {
  const [id, setId] = useState(initialId);
  const [published, setPublished] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [report, setReport] = useState<Verification | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (source: string) => {
    setError(null);
    try {
      setReport(await verifyClearing(JSON.parse(source) as PublishedClearing, webSha256));
    } catch (e) {
      setReport(null);
      setError((e as Error).message);
    }
  }, []);

  const load = useCallback(
    async (requestId: string) => {
      if (!/^\d+$/.test(requestId)) return;
      setBusy(true);
      setError(null);
      setReport(null);
      try {
        const res = await fetch(`/api/requests/${requestId}/clearing`, { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status === 404 ? 'This request has no published clearing yet.' : `The server answered ${res.status}.`);
        const pretty = JSON.stringify(await res.json(), null, 2);
        setPublished(pretty);
        setText(pretty);
        await run(pretty);
      } catch (e) {
        setPublished(null);
        setText('');
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [run],
  );

  useEffect(() => {
    if (initialId) void load(initialId);
  }, [initialId, load]);

  const edited = published !== null && text !== published;
  const check = (k: CheckKey) => report?.checks.find((c) => c.key === k);

  return (
    <div className="vf">
      <form
        className="vf__load"
        onSubmit={(e) => {
          e.preventDefault();
          void load(id.trim());
        }}
      >
        <label htmlFor="vf-id">Request number</label>
        <input id="vf-id" className="ps-input" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} placeholder="1000012" />
        <Button type="submit" busy={busy} disabled={!/^\d+$/.test(id.trim())}>
          Load the published data
        </Button>
      </form>

      {error ? <Callout tone="danger" title="Could not verify">{error}</Callout> : null}

      {published !== null ? (
        <>
          <details className="vf__data">
            <summary>Canonical inputs and result (editable)</summary>
            <p className="vf__note">
              This is exactly what Parasol published. Edit any value and verify again, or{' '}
              <a href={`/api/requests/${id.trim()}/clearing`} download={`parasol-clearing-${id.trim()}.json`}>
                download it
              </a>{' '}
              and run <code>corepack pnpm recompute</code> yourself.
            </p>
            <textarea className="vf__json" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} rows={14} aria-label="Published clearing data" />
          </details>
          <div className="vf__actions">
            <Button size="sm" onClick={() => void run(text)}>
              Verify in this browser
            </Button>
            <Button size="sm" variant="secondary" onClick={() => { const t = tampered(published, 'bid'); setText(t); void run(t); }}>
              Tamper: lower one bid
            </Button>
            <Button size="sm" variant="secondary" onClick={() => { const t = tampered(published, 'rate'); setText(t); void run(t); }}>
              Tamper: raise the clearing rate
            </Button>
            {edited ? (
              <Button size="sm" variant="ghost" onClick={() => { setText(published); void run(published); }}>
                Back to the published data
              </Button>
            ) : null}
          </div>
          {edited ? <p className="vf__note vf__note--warn">You are verifying an edited copy, not the published data.</p> : null}
        </>
      ) : null}

      {report ? (
        <div className="vf__groups">
          <section className="vf__group" aria-labelledby="vf-g1">
            <h2 id="vf-g1">1. Commitment integrity</h2>
            <p className="vf__note">
              SHA-256 of the canonical inputs and result, computed in this browser, against the fingerprint Parasol published. Change any value and it no
              longer matches.
            </p>
            <ul className="vf__list">
              <li>
                <Mark ok={check('commitment')!.ok} /> <span>{LABEL.commitment}</span>
              </li>
            </ul>
            <dl className="vf__hashes">
              <dt>Published</dt>
              <dd><code>{report.publishedCommitment}</code></dd>
              <dt>Computed here</dt>
              <dd><code>{report.computedCommitment}</code></dd>
            </dl>
          </section>

          <section className="vf__group" aria-labelledby="vf-g2">
            <h2 id="vf-g2">2. Mathematical consistency</h2>
            <p className="vf__note">The result recomputed in this browser from the inputs alone, with the same auction engine the server runs, compared field by field.</p>
            {report.error ? (
              <Callout tone="danger" title="The inputs cannot be read">{report.error}</Callout>
            ) : (
              <ul className="vf__list">
                {MATH.map((k) => {
                  const c = check(k)!;
                  return (
                    <li key={k}>
                      <Mark ok={c.ok} /> <span>{LABEL[k]}</span>
                      <Detail k={k} detail={c.detail} recomputed={report.recomputed} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="vf__group" aria-labelledby="vf-g3">
            <h2 id="vf-g3">3. Bid-set completeness</h2>
            <p>
              <Badge tone="warn" glyph="alert">Not checkable here</Badge>
            </p>
            <p className="vf__note">
              The fingerprint covers the bids Parasol published. It cannot show that no bid was left out. A backer can check that their own bid is in the
              inputs, and every bid has its own escrow on Solana Explorer.
            </p>
          </section>

          <section className="vf__group" aria-labelledby="vf-g4">
            <h2 id="vf-g4">4. On-chain enforcement</h2>
            <p>
              <Badge tone="warn" glyph="alert">Not enforced by the chain</Badge>
            </p>
            <p className="vf__note">
              The fingerprint is published by Parasol&apos;s server, not stored by the escrow program, so it is not immutable on chain. Parasol&apos;s resolver
              key writes it as evidence text in the escrows it moves at clearing; the program keeps that text but does not check the auction. The chain
              enforces the collateral rules: who can fund, and who an escrow can pay.
            </p>
          </section>

          <Callout tone={report.ok ? 'ok' : 'danger'} title={report.ok ? 'Every check passed' : 'Verification failed'}>
            {report.ok
              ? 'The published result follows from the published inputs, and the fingerprint covers both. Groups 3 and 4 still apply.'
              : 'The data verified here does not match the published fingerprint or does not follow from its inputs.'}
          </Callout>
        </div>
      ) : null}
    </div>
  );
}
