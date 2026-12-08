// The protection screen (E1-S6, SPEC §9 screen 4): status, money, escrows and evidence in plain sight.
// Layout: header with status, key figures, a timeline from clearing to settlement, then the outcome with its
// evidence, the backers' escrows and the point on the map.
import Link from 'next/link';
import { templateInfo } from '@parasol/core';
import type { ProtectionView as View } from '../../../lib/protection-view';
import { termsLine } from '../../../lib/request-templates';
import { explorerContract, explorerTx, onChain, utc } from '../../../lib/format';
import { Address } from '../../../components/Address';
import { Badge, StatusPill, type Glyph, type Tone } from '../../../components/Badge';
import { Callout } from '../../../components/Callout';
import { Card } from '../../../components/Card';
import { Map } from '../../../components/Map';
import { Money, Rate } from '../../../components/Money';
import { Stat, StatGroup } from '../../../components/Stat';
import { Countdown } from './Countdown';
import { settlementStatus, transferFor, type Transfer } from '../../../lib/settlement-status';
import { outcomeSummary, settlementStep } from '../../../lib/outcome-summary';
import { TriggerEvidence } from '../../../components/charts/TriggerEvidence';
import type { Evidence } from '../../../lib/evidence';
import './protection.css';
import { CHAIN_NAME, isSolana } from '../../../lib/chain';

const STATUS_TEXT: Record<string, string> = {
  active: 'Active',
  // The protection's result only; whether money moved is the settlement status (E10-S3).
  triggered: 'Triggered',
  expired: 'Ended without a trigger',
  disputed: 'Disputed: waiting for the arbiter',
};

const ESCROW: Record<string, { label: string; tone: Tone; glyph: Glyph }> = {
  created: { label: 'Created', tone: 'warn', glyph: 'clock' },
  funded: { label: 'Funded', tone: 'ok', glyph: 'lock' },
  disputed: { label: 'Waiting for the arbiter', tone: 'warn', glyph: 'clock' },
  released_to_backer: { label: 'Returned to backer', tone: 'neutral', glyph: 'arrow' },
  paid_to_buyer: { label: 'Paid to buyer', tone: 'accent', glyph: 'arrow' },
  resolved: { label: 'Split by the arbiter', tone: 'neutral', glyph: 'check' },
};

const TEMPLATE_BADGE: Record<string, { label: string; tone: Tone; glyph: Glyph }> = {
  'wildfire.perimeter': { label: 'Wildfire', tone: 'warn', glyph: 'bolt' },
  'rain.rolling_max': { label: 'Rain', tone: 'info', glyph: 'info' },
  'quake.magnitude_radius': { label: 'Earthquake', tone: 'accent', glyph: 'alert' },
};
const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

function EscrowPill({ status }: { status: string }) {
  const e = ESCROW[status] ?? { label: status.replace(/_/g, ' '), tone: 'neutral' as Tone, glyph: 'dot' as Glyph };
  return (
    <Badge tone={e.tone} glyph={e.glyph}>
      {e.label}
    </Badge>
  );
}

function EscrowLink({ id }: { id: string }) {
  return onChain(id) ? (
    <a href={explorerContract(id)} target="_blank" rel="noreferrer" className="pv-code">
      <code>{id.slice(0, 5)}…{id.slice(-4)}</code>
    </a>
  ) : (
    <code className="pv-code">{id}</code>
  );
}

/** A share's payouts and its transfer state: "Transfer confirmed" only with the arbiter's transaction hash (E10-S3). */
function Payouts({ share, buyer, transfer }: { share: View['shares'][number]; buyer: string; transfer: Transfer }) {
  return (
    <>
      {share.payouts.map((p) => (
        <div key={p.to}>
          <Money value={p.amount} maxFraction={6} /> to {p.to === buyer ? 'buyer' : <Address value={p.to} kind="account" />}
        </div>
      ))}
      {transfer.state === 'confirmed' ? (
        <Badge tone="ok" glyph="check">
          Transfer confirmed · <TxLink hash={transfer.txHash} />
        </Badge>
      ) : transfer.state === 'pending' ? (
        <Badge tone="warn" glyph="clock">
          Transfer pending
        </Badge>
      ) : share.payouts.length === 0 ? (
        '—'
      ) : null}
    </>
  );
}

function TxLink({ hash }: { hash: string }) {
  return onChain(hash) ? (
    <a href={explorerTx(hash)} target="_blank" rel="noreferrer" className="pv-code">
      <code>{hash.slice(0, 6)}…{hash.slice(-4)}</code>
    </a>
  ) : (
    <code className="pv-code">{hash}</code>
  );
}

const DISPUTE: Record<string, { label: string; tone: Tone; glyph: Glyph }> = {
  open: { label: 'Open: settlement waits for the arbiter', tone: 'warn', glyph: 'clock' },
  dismissed: { label: 'Dismissed: the outcome stands', tone: 'neutral', glyph: 'check' },
  upheld: { label: 'Upheld: the outcome was overturned', tone: 'accent', glyph: 'alert' },
};

/** Challenges to the outcome (E4-S4): counter-evidence anyone filed during the dispute window. */
function Challenges({ disputes, windowOpen }: { disputes: View['disputes']; windowOpen: boolean }) {
  if (disputes.length === 0 && !windowOpen) return null;
  return (
    <section className="pv-challenges" aria-labelledby="challenges">
      <h3 id="challenges" className="pv-small">
        Challenges ({disputes.length})
      </h3>
      {windowOpen ? (
        <p className="pv-small">
          Anyone can challenge this outcome until the window closes, with a short explanation and a link or a file's
          fingerprint. Nothing moves while a challenge is open.
        </p>
      ) : null}
      {disputes.length > 0 ? (
        <ul className="pv-challenges__list">
          {disputes.map((d) => {
            const s = DISPUTE[d.status] ?? { label: d.status, tone: 'neutral' as Tone, glyph: 'dot' as Glyph };
            return (
              <li key={d.id.toString()}>
                <Badge tone={s.tone} glyph={s.glyph}>
                  {s.label}
                </Badge>{' '}
                <span className="pv-small">{utc(d.submittedAt)}</span>
                <p>{d.text}</p>
                {d.url ? (
                  <a href={d.url} target="_blank" rel="noreferrer nofollow">
                    {d.url}
                  </a>
                ) : null}
                {d.fileSha256 ? (
                  <p className="pv-small">
                    File fingerprint <code className="pv-hash">{d.fileSha256}</code>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

/** The result at a glance (CW-05): trigger met or not, what the source recorded against the threshold, and what remains to settle. */
function OutcomeResult({ view, windowOpen, fireName }: { view: View; windowOpen: boolean; fireName?: string | null }) {
  const { request, protection, source, disputes, arbiterActions, shares } = view;
  const o = protection.outcome!;
  const sum = outcomeSummary(request, o, fireName);
  const step = settlementStep({ outcome: o, disputes, actions: arbiterActions, escrows: shares.map((s) => s.escrow), windowOpen });
  const overturned = disputes.some((d) => d.status === 'upheld');
  return (
    <div className={`pv-result ${o.triggered ? 'is-triggered' : ''}`}>
      <span className="pv-result__label">Result</span>
      <strong>{sum.headline}</strong>
      {sum.observed || sum.threshold ? (
        <span>
          {[sum.observed, sum.threshold].filter(Boolean).join(' ')}
          {source ? ` Source: ${source.name}.` : ''}
        </span>
      ) : null}
      {overturned ? <span>The arbiter overturned this result after a challenge; settlement follows the opposite result.</span> : null}
      <p className="pv-result__step">
        {step.kind === 'confirmed' ? (
          <Badge tone="ok" glyph="check">
            {step.title}
          </Badge>
        ) : (
          <Badge tone={step.kind === 'returned' ? 'neutral' : step.kind === 'awaiting_arbiter' || step.kind === 'challenged' ? 'warn' : 'info'} glyph={step.kind === 'returned' ? 'arrow' : 'clock'}>
            {step.title}
          </Badge>
        )}{' '}
        {step.text}
        {step.kind === 'awaiting_arbiter' ? (
          <>
            {' '}
            <Link href="/ops/arbiter">Open the arbiter panel →</Link>
          </>
        ) : null}
        {step.kind === 'confirmed'
          ? step.txHashes.map((h, i) => (
              <span key={h} className="pv-result__tx">
                {onChain(h) ? (
                  <a href={explorerTx(h)} target="_blank" rel="noreferrer">
                    View confirmed {CHAIN_NAME} transaction{step.txHashes.length > 1 ? ` ${i + 1}` : ''} ↗
                  </a>
                ) : (
                  <>
                    Transaction{step.txHashes.length > 1 ? ` ${i + 1}` : ''} <code className="pv-code">{h}</code>
                  </>
                )}
              </span>
            ))
          : null}
      </p>
    </div>
  );
}

const day = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
const micro = (v: number) => (v / 1_000_000).toFixed(4);

export function ProtectionView({
  view,
  now,
  evidence = null,
  sample = false,
  testView = false,
}: {
  view: View;
  now: number;
  evidence?: Evidence | null;
  /** A sample protection from the test view's sample market (D34): read-only, not on the Stellar network. */
  sample?: boolean;
  /** The visitor is in the test view (D34): REPLAY marks and operator links show. */
  testView?: boolean;
}) {
  const { request, protection, shares, source, deposit, disputeWindowEndsAt, arbiterActions, disputes } = view;
  const windowOpen = disputeWindowEndsAt !== undefined && now < disputeWindowEndsAt;
  const o = protection.outcome;
  const id = request.id.toString();
  const tb = TEMPLATE_BADGE[request.templateId] ?? { label: request.templateId, tone: 'neutral' as Tone, glyph: 'dot' as Glyph };
  let info: ReturnType<typeof templateInfo> | null = null;
  try {
    info = templateInfo(request.templateId);
  } catch {
    info = null;
  }
  const lat = request.latMicro / 1_000_000;
  const lon = request.lonMicro / 1_000_000;
  const settlement = settlementStatus({ outcome: o, disputes, actions: arbiterActions, escrows: shares.map((s) => s.escrow) });
  const settled = settlement.label === 'Transfer confirmed' || settlement.label === 'Returned to backers';
  const offeredTotal = shares.reduce((sum, s) => sum + (s.offered ?? s.amount), 0n);

  // Term progress, in whole percent.
  const span = request.termEnd - request.termStart;
  const termPct = now <= request.termStart ? 0 : now >= request.termEnd ? 100 : Math.floor(((now - request.termStart) * 100) / span);

  const timeline: { label: string; when: string; state: 'done' | 'current' | 'todo' }[] = [
    { label: 'Auction cleared', when: day(request.auctionEnd), state: 'done' },
    { label: 'Term starts', when: day(request.termStart), state: now >= request.termStart ? 'done' : 'current' },
    {
      label: 'Term ends',
      when: day(request.termEnd),
      state: now >= request.termEnd || o ? 'done' : now >= request.termStart ? 'current' : 'todo',
    },
    { label: 'Outcome posted', when: o ? day(o.postedAt) : 'from public data', state: o ? 'done' : 'todo' },
    { label: 'Settled', when: settled ? settlement.label : 'payout or return', state: settled ? 'done' : o ? 'current' : 'todo' },
  ];

  return (
    <main className="ps-container pv">
      <Link href={`/requests/${id}`} className="pv-back">
        ← Request #{id}
      </Link>

      <header className="pv-head">
        <div className="pv-head__badges">
          <Badge tone={tb.tone} glyph={tb.glyph}>
            {tb.label}
          </Badge>
          <StatusPill status={protection.status} label={STATUS_TEXT[protection.status]} />
          {request.replay && testView ? (
            <Badge tone="warn" glyph="clock">
              REPLAY
            </Badge>
          ) : null}
          {request.replay && !testView ? <Badge tone="neutral">Historical case</Badge> : null}
          {sample ? <Badge tone="neutral">Sample</Badge> : null}
        </div>
        <h1 className="pv-head__title">
          {KIND[request.exposure.kind] ?? request.exposure.kind} protection <span className="pv-head__id">#{id}</span>
        </h1>
        <p className="pv-head__sub">
          {info?.title ?? 'Protection'} · {micro(request.latMicro)}, {micro(request.lonMicro)} · buyer{' '}
          <Address value={request.buyer} kind="account" />
        </p>
      </header>

      <StatGroup label="Key figures" className="pv-stats">
        <Stat label="Requested protection amount" value={<Money value={request.limit} maxFraction={6} />} hint="Asked for by the buyer; backers may fund less." />
        <Stat
          label="Funded protection amount"
          value={<Money value={protection.filledLimit} maxFraction={6} />}
          hint={
            <>
              Gross payout if the trigger is met · <Money value={offeredTotal} maxFraction={6} /> offered by {shares.length} backers
            </>
          }
        />
        <Stat
          label="Annual clearing rate"
          value={<Rate bps={protection.clearingRateBps} suffix={null} />}
          hint="Per year, not the term price."
        />
        <Stat label="Price set at auction" value={<Money value={protection.price} maxFraction={6} />} hint="Cost for the full term." />
        <Stat label="Settlement status" value={settlement.label} hint={settlement.detail} />
      </StatGroup>

      <Card title="Timeline" eyebrow={`Term ${day(request.termStart)} → ${day(request.termEnd)} · ${termPct} % elapsed`} headingId="timeline" className="pv-timeline-card">
        <div className="pv-term" role="progressbar" aria-label="Term elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={termPct} aria-valuetext={`${termPct} % elapsed`}>
          <span style={{ width: `${termPct}%` }} />
        </div>
        <ol className="pv-timeline">
          {timeline.map((t) => (
            <li key={t.label} className={`is-${t.state}`}>
              <span className="pv-timeline__dot" aria-hidden="true" />
              <span className="pv-timeline__label">{t.label}</span>
              <span className="pv-timeline__when">{t.when}</span>
            </li>
          ))}
        </ol>
      </Card>

      <div className="pv-grid">
        <div className="pv-main">
          <Card title="Outcome and evidence" eyebrow="Published from public data · signed by the arbiter" headingId="outcome">
            <p className="pv-small">The operator publishes the result using public data. An arbiter signs the {testView ? 'testnet payout.' : 'payout.'}</p>
            {info ? <p className="pv-question">{info.question}</p> : null}
            {termsLine(request.templateId, request.params, request.threshold) ? (
              <p className="pv-question">Terms: {termsLine(request.templateId, request.params, request.threshold)}</p>
            ) : null}
            {!o ? (
              <Callout tone="info" title="Result pending: no result published yet.">
                Nothing moves without one. When the term ends or an event happens, the resolver reads the stored public data and posts the
                result with its evidence and hash.
              </Callout>
            ) : (
              <>
                <OutcomeResult view={view} windowOpen={windowOpen} fireName={evidence?.kind === 'wildfire' && o.triggered ? evidence.fire?.name : null} />
                {evidence ? (
                  <section className="pv-evidence" aria-labelledby="evidence-chart">
                    <h3 id="evidence-chart" className="pv-evidence__title">
                      {evidence.kind === 'wildfire' ? 'The fire perimeter and the point' : evidence.kind === 'rain' ? `Rolling ${evidence.series.windowHours} h rainfall over the term` : 'Epicentres around the trigger circle'}
                    </h3>
                    <TriggerEvidence evidence={evidence} />
                  </section>
                ) : null}
                <dl className="pv-dl">
                  {o.windowStartUtc && (
                    <div>
                      <dt>Window</dt>
                      <dd>
                        {o.windowStartUtc} to {o.windowEndUtc}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Source</dt>
                    <dd>
                      {source ? (
                        <a href={source.url} target="_blank" rel="noreferrer">
                          {source.name}
                        </a>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>Evidence</dt>
                    <dd>
                      <code className="pv-hash">{o.evidenceRef}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Data fingerprint</dt>
                    <dd>
                      <details className="ps-verify">
                        <summary>Show</summary>
                        <code className="pv-hash">{o.dataSha256}</code>
                      </details>
                    </dd>
                  </div>
                  <div>
                    <dt>Data retrieved</dt>
                    <dd>{o.retrievedAtUtc}</dd>
                  </div>
                  <div>
                    <dt>Posted</dt>
                    <dd>{utc(o.postedAt)}</dd>
                  </div>
                  {disputeWindowEndsAt !== undefined && (
                    <div>
                      <dt>Dispute window</dt>
                      <dd>
                        ends {utc(disputeWindowEndsAt)}: <Countdown endsAt={disputeWindowEndsAt} now={now} />
                      </dd>
                    </div>
                  )}
                </dl>
                <Challenges disputes={disputes} windowOpen={windowOpen} />
              </>
            )}
            {source && !o ? (
              <p className="pv-small">
                Data source:{' '}
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>{' '}
                · {source.publisher} · {source.licence}
              </p>
            ) : null}
          </Card>

          <Card title="Backers and escrows" eyebrow="Collateral, never in Parasol's hands" headingId="shares">
            <div className="pv-table-wrap">
              <table className="pv-table">
                <thead>
                  <tr>
                    <th scope="col">Backer</th>
                    <th scope="col" className="pv-num">
                      Filled / offered
                    </th>
                    <th scope="col">Escrow</th>
                    <th scope="col">State</th>
                    <th scope="col">Payouts</th>
                  </tr>
                </thead>
                <tbody>
                  {shares.map((s) => (
                    <tr key={s.bidId.toString()}>
                      <td>
                        <span className="ps-cell-label">Backer</span>
                        <Address value={s.backer} kind="account" />
                      </td>
                      <td className="pv-num">
                        <span className="ps-cell-label">Filled / offered</span>
                        <span>
                        <Money value={s.amount} maxFraction={6} />
                        {s.offered !== undefined && s.offered !== s.amount ? (
                          <span className="pv-locked">
                            of <Money value={s.offered} maxFraction={6} /> offered; <Money value={s.offered - s.amount} maxFraction={6} />{' '}
                            {settled ? 'went back to the backer at settlement' : 'locked until settlement'}
                          </span>
                        ) : null}
                        </span>
                      </td>
                      <td><span className="ps-cell-label">Escrow</span>{s.escrow ? <EscrowLink id={s.escrow.contractId} /> : '—'}</td>
                      <td><span className="ps-cell-label">State</span>{s.escrow ? <EscrowPill status={s.escrow.status} /> : 'no escrow recorded'}</td>
                      <td>
                        <span className="ps-cell-label">Payouts</span>
                        <Payouts share={s} buyer={request.buyer} transfer={transferFor(s.escrow?.contractId, arbiterActions)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {isSolana() ? null : <p className="pv-small">Amounts are before the Trustless Work fee, which each receiver pays.</p>}
          </Card>
        </div>

        <aside className="pv-aside">
          <Card title="Where" eyebrow="Trigger point" headingId="where" headingLevel={2}>
            <div className="pv-map">
              <Map
                markers={[{ id, lat, lon, text: tb.label, label: `${tb.label} protection #${id}`, tone: tb.tone }]}
                center={[lon, lat]}
                zoom={11}
                ariaLabel={`Map of the protected point at ${micro(request.latMicro)}, ${micro(request.lonMicro)}`}
              />
            </div>
          </Card>

          {deposit ? (
            <Card title="Buyer deposit" headingId="deposit" headingLevel={2}>
              <p className="pv-row">
                <EscrowLink id={deposit.contractId} /> <EscrowPill status={deposit.status} />
              </p>
              <p className="pv-small">
                Holds <Money value={deposit.amount} maxFraction={6} />. At clearing it pays the price and fee; the rest returns to the buyer.
              </p>
            </Card>
          ) : null}

          {arbiterActions.length > 0 && (
            <Card title="Arbiter resolutions" headingId="arbiter" headingLevel={2}>
              <ul className="pv-actions">
                {arbiterActions.map((a) => (
                  <li key={a.id.toString()}>
                    <span className="pv-actions__what">
                      {a.purpose.charAt(0).toUpperCase() + a.purpose.slice(1).replace(/_/g, ' ')} · <EscrowLink id={a.escrowId} />
                    </span>
                    {a.status === 'submitted' && a.txHash ? (
                      <Badge tone="ok" glyph="check">
                        Signed · <TxLink hash={a.txHash} />
                      </Badge>
                    ) : a.status === 'pending' ? (
                      <Badge tone="warn" glyph="clock">
                        Waiting for signature
                      </Badge>
                    ) : (
                      <Badge>{a.status}</Badge>
                    )}
                  </li>
                ))}
              </ul>
              {testView && !sample ? (
                <Link href="/ops/arbiter" className="pv-small">
                  Open the arbiter panel →
                </Link>
              ) : null}
            </Card>
          )}
        </aside>
      </div>
    </main>
  );
}
