import { USDC_DECIMALS, formatBps, formatUnits } from './format';

/**
 * An amount of test USDC from base units (bigint or decimal string). Integer formatting only.
 */
export function Money({
  value,
  decimals = USDC_DECIMALS,
  maxFraction = 2,
  unit = 'USDC',
  className,
}: {
  value: bigint | string;
  decimals?: number;
  maxFraction?: number;
  unit?: string | null;
  className?: string;
}) {
  return (
    <span className={['ps-money', className].filter(Boolean).join(' ')}>
      <span className="ps-money__value">{formatUnits(value, decimals, maxFraction)}</span>
      {unit ? (
        <>
          {' '}
          <span className="ps-money__unit">{unit}</span>
        </>
      ) : null}
    </span>
  );
}

/** A yearly rate from integer basis points: 420 -> "4.20 % a year". */
export function Rate({ bps, suffix = 'a year', className }: { bps: number; suffix?: string | null; className?: string }) {
  return (
    <span className={['ps-money', className].filter(Boolean).join(' ')}>
      <span className="ps-money__value">{formatBps(bps)}</span>
      {suffix ? <span className="ps-money__unit"> {suffix}</span> : null}
    </span>
  );
}
