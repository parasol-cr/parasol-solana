// The protection screen (E1-S6, SPEC §9 screen 4): status, money, escrows and evidence in plain sight.
import type { ProtectionView as View } from '../../../lib/protection-view';
import { bpsPercent, explorerContract, explorerTx, onChain, shortAddr, usdc, utc } from '../../../lib/format';
import { Countdown } from './Countdown';

const STATUS_TEXT: Record<string, string> = {
  active: 'Active',
  triggered: 'Triggered: paid to the buyer',
  expired: 'Ended without a trigger: capital returned to backers',
  disputed: 'Disputed',
};

const ESCROW_TEXT: Record<string, string> = {
  created: 'created',
  funded: 'funded',
  disputed: 'waiting for the arbiter',
  released_to_backer: 'returned to backer',
  paid_to_buyer: 'paid to buyer',
  resolved: 'split by the arbiter',
};

function EscrowLink({ id }: { id: string }) {
  return onChain(id) ? (
    <a href={explorerContract(id)} target="_blank" rel="noreferrer">
      <code>{shortAddr(id)}</code>
    </a>
  ) : (
    <code>{id}</code>
  );
}

function TxLink({ hash }: { hash: string }) {
  return onChain(hash) ? (
    <a href={explorerTx(hash)} target="_blank" rel="noreferrer">
      <code>{shortAddr(hash)}</code>
    </a>
  ) : (
    <code>{hash}</code>
  );
}

const dl = { display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 16px' } as const;

export function ProtectionView({ view, now }: { view: View; now: number }) {
  const { request, protection, shares, source, deposit, disputeWindowEndsAt, arbiterActions } = view;
  const o = protection.outcome;
  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 20 }}>
      <h1>Protection #{request.id.toString()}</h1>

      <section aria-labelledby="summary">
        <h2 id="summary">Summary</h2>
        <dl style={dl}>
          <dt>Status</dt>
          <dd>{STATUS_TEXT[protection.status] ?? protection.status}</dd>
          <dt>Template</dt>
          <dd>
            {request.templateId} v{request.templateVersion}
          </dd>
          <dt>Buyer</dt>
          <dd>
            <code>{request.buyer}</code>
          </dd>
          <dt>Term</dt>
          <dd>
            {utc(request.termStart)} to {utc(request.termEnd)}
          </dd>
          <dt>Filled limit</dt>
          <dd>
            {usdc(protection.filledLimit)} of {usdc(request.limit)} requested
          </dd>
          <dt>Clearing rate</dt>
          <dd>
            {bpsPercent(protection.clearingRateBps)} per year ({protection.clearingRateBps} bps)
          </dd>
          <dt>Price</dt>
          <dd>{usdc(protection.price)}</dd>
          {deposit && (
            <>
              <dt>Buyer deposit escrow</dt>
              <dd>
                <EscrowLink id={deposit.contractId} /> ({ESCROW_TEXT[deposit.status] ?? deposit.status})
              </dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="shares">
        <h2 id="shares">Backers and escrows</h2>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th align="left">Backer</th>
              <th align="left">Share</th>
              <th align="left">Escrow</th>
              <th align="left">State</th>
              <th align="left">Payouts</th>
            </tr>
          </thead>
          <tbody>
            {shares.map((s) => (
              <tr key={s.bidId.toString()} style={{ borderTop: '1px solid #ddd' }}>
                <td>
                  <code title={s.backer}>{shortAddr(s.backer)}</code>
                </td>
                <td>{usdc(s.amount)}</td>
                <td>{s.escrow ? <EscrowLink id={s.escrow.contractId} /> : '—'}</td>
                <td>{s.escrow ? (ESCROW_TEXT[s.escrow.status] ?? s.escrow.status) : 'no escrow recorded'}</td>
                <td>
                  {s.payouts.length === 0
                    ? '—'
                    : s.payouts.map((p) => (
                        <div key={p.to}>
                          {usdc(p.amount)} to <code title={p.to}>{p.to === request.buyer ? 'buyer' : shortAddr(p.to)}</code>
                        </div>
                      ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ fontSize: 14 }}>Amounts are before the Trustless Work fee, which each receiver pays (D23).</p>
      </section>

      <section aria-labelledby="outcome">
        <h2 id="outcome">Outcome and evidence</h2>
        {!o ? (
          <p>No outcome posted yet. Nothing moves without one.</p>
        ) : (
          <dl style={dl}>
            <dt>Result</dt>
            <dd>
              <strong>{o.triggered ? 'Triggered' : 'Not triggered'}</strong>
            </dd>
            {o.observedValue !== undefined && (
              <>
                <dt>Observed value</dt>
                <dd>{o.observedValue}</dd>
              </>
            )}
            {o.windowStartUtc && (
              <>
                <dt>Window</dt>
                <dd>
                  {o.windowStartUtc} to {o.windowEndUtc}
                </dd>
              </>
            )}
            <dt>Source</dt>
            <dd>
              {source ? (
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>
              ) : null}{' '}
              ({o.dataVersion})
            </dd>
            <dt>Evidence</dt>
            <dd>
              <code>{o.evidenceRef}</code>
            </dd>
            <dt>Data SHA-256</dt>
            <dd>
              <code style={{ wordBreak: 'break-all' }}>{o.dataSha256}</code>
            </dd>
            <dt>Data retrieved</dt>
            <dd>{o.retrievedAtUtc}</dd>
            <dt>Posted</dt>
            <dd>{utc(o.postedAt)}</dd>
            {disputeWindowEndsAt !== undefined && (
              <>
                <dt>Dispute window</dt>
                <dd>
                  ends {utc(disputeWindowEndsAt)}: <Countdown endsAt={disputeWindowEndsAt} now={now} />
                </dd>
              </>
            )}
          </dl>
        )}
      </section>

      {arbiterActions.length > 0 && (
        <section aria-labelledby="arbiter">
          <h2 id="arbiter">Arbiter resolutions</h2>
          <ul>
            {arbiterActions.map((a) => (
              <li key={a.id.toString()}>
                {a.purpose} of escrow <EscrowLink id={a.escrowId} />:{' '}
                {a.status === 'submitted' && a.txHash ? (
                  <>
                    signed, tx <TxLink hash={a.txHash} />
                  </>
                ) : a.status === 'pending' ? (
                  'waiting for the arbiter signature'
                ) : (
                  a.status
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
