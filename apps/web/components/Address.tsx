import { explorerUrl, shortAddress, type ExplorerKind } from './format';
import { explorerName } from '../lib/chain';

/**
 * A Stellar account, contract or transaction, shortened ("GABC…WXYZ") with the full value in the
 * tooltip and for screen readers. Links to Stellar Expert on the test network unless `link={false}`.
 */
export function Address({
  value,
  kind,
  link = true,
  full = false,
  className,
}: {
  value: string;
  kind?: ExplorerKind;
  link?: boolean;
  /** Show the whole value instead of the short form (wraps on narrow screens). */
  full?: boolean;
  className?: string;
}) {
  const text = full ? value : shortAddress(value);
  const c = ['ps-address', full ? 'ps-address--full' : '', className].filter(Boolean).join(' ');
  const body = (
    <>
      <span aria-hidden={full ? undefined : true}>{text}</span>
      {full ? null : <span className="sr-only">{value}</span>}
    </>
  );
  if (!link) {
    return (
      <code className={c} title={value}>
        {body}
      </code>
    );
  }
  return (
    <a className={c} href={explorerUrl(value, kind)} title={`${value}, view on ${explorerName()}`} target="_blank" rel="noreferrer">
      <code>{body}</code>
      <span className="sr-only"> (opens {explorerName()} in a new tab)</span>
      <svg className="ps-address__ext" width="11" height="11" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M9 2h5v5M14 2L7 9M12 10v4H2V4h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </a>
  );
}
