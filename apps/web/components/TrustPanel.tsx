// Trust panel (E7-S2; PRD G5, VISION §7, D24). Pure props, no data fetching: every request and
// protection screen passes what it knows, and the panel says plainly what is still missing.
import { useId, type ReactNode } from 'react';
import { Address } from './Address';
import { Badge, StatusPill } from './Badge';
import { Money } from './Money';
import { isSolana } from '../lib/chain';

export type TrustEscrowStatus = 'not_created' | 'created' | 'funded' | 'released_to_backer' | 'paid_to_buyer';

export type TrustEscrow = {
  /** What this escrow holds, e.g. "Buyer deposit" or "Backer 2 collateral". */
  label: string;
  /** Trustless Work escrow contract id (C…); null while it is not created yet. */
  contractId: string | null;
  status: TrustEscrowStatus;
  /** Amount in USDC base units, if known. */
  amount?: bigint | string;
};

export type TrustPanelProps = {
  /** Where the trigger's measurement comes from. */
  source: {
    name: string;
    publisher?: string;
    licence?: string;
    url?: string;
    /** Template id and version the request was created with, e.g. "wildfire.perimeter" v1. */
    templateId?: string;
    templateVersion?: number | string;
    /** Version or retrieval time of the dataset itself, if pinned. */
    dataVersion?: string;
  };
  /** Hash of the evidence the resolver used; absent until the trigger is checked. */
  evidence?: {
    /** SHA-256 hex of the canonical evidence. */
    hash: string;
    url?: string;
    /** e.g. "Fire perimeter, retrieved 2025-01-31 18:02 UTC". */
    description?: string;
  } | null;
  escrows: readonly TrustEscrow[];
  /** Plain-language basis-risk note for the template. */
  basisRisk: string;
  exposure: {
    /** L0 = declared by the buyer; L1 = verified (D24). */
    verified: boolean;
    kind?: 'home' | 'farm' | 'business';
    declaredValue?: bigint | string;
    /** Active protection by this wallet within 100 m on the same template, in base units. */
    activeNearby?: bigint | string;
  };
  /** Heading level for the panel title, to fit the page outline (default 2). */
  headingLevel?: 2 | 3;
  title?: ReactNode;
  className?: string;
};

const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

export function TrustPanel({ source, evidence, escrows, basisRisk, exposure, headingLevel = 2, title = 'Why you can trust this', className }: TrustPanelProps) {
  const H = `h${headingLevel}` as 'h2' | 'h3';
  const Sub = `h${headingLevel + 1}` as 'h3' | 'h4';
  const uid = useId().replace(/:/g, '');
  const id = (part: string) => `ps-trust-${uid}-${part}`;
  const funded = escrows.filter((e) => e.status === 'funded').length;
  return (
    <aside className={['ps-trust', className].filter(Boolean).join(' ')} aria-labelledby={id('title')}>
      <header className="ps-trust__head">
        <H id={id('title')} className="ps-trust__title">
          {title}
        </H>
        <p className="ps-trust__lede">
          The operator publishes the result using public data. An arbiter signs the testnet payout. Funds sit in escrows you can
          inspect; Parasol never holds them.
        </p>
      </header>

      <section className="ps-trust__section" aria-labelledby={id('source')}>
        <Sub id={id('source')} className="ps-trust__label">
          Data source
        </Sub>
        <p className="ps-trust__value">
          {source.url ? (
            <a href={source.url} target="_blank" rel="noreferrer">
              {source.name}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            source.name
          )}
        </p>
        <dl className="ps-trust__meta">
          {source.publisher ? (
            <div>
              <dt>Publisher</dt>
              <dd>{source.publisher}</dd>
            </div>
          ) : null}
          {source.licence ? (
            <div>
              <dt>Licence</dt>
              <dd>{source.licence}</dd>
            </div>
          ) : null}
          {source.templateId ? (
            <div>
              <dt>Template</dt>
              <dd>
                <code>{source.templateId}</code>
                {source.templateVersion !== undefined ? <> · v{String(source.templateVersion)}</> : null}
              </dd>
            </div>
          ) : null}
          {source.dataVersion ? (
            <div>
              <dt>Data version</dt>
              <dd>{source.dataVersion}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="ps-trust__section" aria-labelledby={id('evidence')}>
        <Sub id={id('evidence')} className="ps-trust__label">
          Evidence
        </Sub>
        {evidence ? (
          <>
            {evidence.description ? <p className="ps-trust__value">{evidence.description}</p> : null}
            <p className="ps-trust__hash">
              <span className="ps-trust__hash-label">SHA-256</span>
              <code>{evidence.hash}</code>
            </p>
            {evidence.url ? (
              <p className="ps-trust__small">
                <a href={evidence.url} target="_blank" rel="noreferrer">
                  Open the evidence<span className="sr-only"> (opens in a new tab)</span>
                </a>{' '}
                and hash it yourself: the result must match.
              </p>
            ) : null}
          </>
        ) : (
          <p className="ps-trust__small">No evidence yet. It appears here, with its hash, when the trigger is checked.</p>
        )}
      </section>

      <section className="ps-trust__section" aria-labelledby={id('escrow')}>
        <Sub id={id('escrow')} className="ps-trust__label">
          Escrows{' '}
          <span className="ps-trust__count">
            {funded} of {escrows.length} funded
          </span>
        </Sub>
        {escrows.length === 0 ? (
          <p className="ps-trust__small">No escrows yet. Each backer funds their own escrow when they bid.</p>
        ) : (
          <ul className="ps-trust__escrows">
            {escrows.map((e, i) => (
              <li key={e.contractId ?? `${e.label}-${i}`} className="ps-trust__escrow">
                <div className="ps-trust__escrow-main">
                  <span className="ps-trust__escrow-label">{e.label}</span>
                  {e.amount !== undefined ? <Money value={e.amount} /> : null}
                </div>
                <div className="ps-trust__escrow-meta">
                  <StatusPill status={e.contractId ? e.status : 'not_created'} />
                  {e.contractId ? <Address value={e.contractId} kind="contract" /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="ps-trust__small">
          {isSolana()
            ? 'Escrows run on an on-chain escrow program on the Solana test network. Links open Solana Explorer.'
            : 'Escrows run on Trustless Work, Stellar test network. Links open Stellar Expert.'}
        </p>
      </section>

      <section className="ps-trust__section ps-trust__section--basis" aria-labelledby={id('basis')}>
        <Sub id={id('basis')} className="ps-trust__label">
          Basis risk
        </Sub>
        <p className="ps-trust__small ps-trust__basis">{basisRisk}</p>
      </section>

      <section className="ps-trust__section" aria-labelledby={id('exposure')}>
        <Sub id={id('exposure')} className="ps-trust__label">
          Exposure
        </Sub>
        <p>
          <StatusPill status={exposure.verified ? 'exposure_verified' : 'exposure_declared'} />
        </p>
        <dl className="ps-trust__meta">
          {exposure.kind ? (
            <div>
              <dt>What is exposed</dt>
              <dd>{KIND[exposure.kind] ?? exposure.kind}</dd>
            </div>
          ) : null}
          {exposure.declaredValue !== undefined ? (
            <div>
              <dt>Declared value</dt>
              <dd>
                <Money value={exposure.declaredValue} />
              </dd>
            </div>
          ) : null}
          {exposure.activeNearby !== undefined ? (
            <div>
              <dt>Active protection within 100 m</dt>
              <dd>
                <Money value={exposure.activeNearby} />
              </dd>
            </div>
          ) : null}
        </dl>
        {exposure.verified ? null : (
          <p className="ps-trust__small">
            The buyer declared this asset and its value; nobody has checked it. The limit cannot exceed the declared value.
          </p>
        )}
      </section>

      <footer className="ps-trust__foot">
        <Badge tone="warn" glyph="alert">
          Test network · test USDC only
        </Badge>
      </footer>
    </aside>
  );
}
