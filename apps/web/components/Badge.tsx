import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger' | 'accent';

/** Small shapes so status never relies on colour alone: each tone has its own glyph. */
export type Glyph = 'dot' | 'check' | 'clock' | 'alert' | 'x' | 'lock' | 'arrow' | 'bolt' | 'info' | 'eye';

export function GlyphIcon({ glyph, size = 12 }: { glyph: Glyph; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false } as const;
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (glyph) {
    case 'check':
      return (
        <svg {...p}>
          <path d="M3 8.5l3.2 3L13 4.5" {...stroke} />
        </svg>
      );
    case 'clock':
      return (
        <svg {...p}>
          <circle cx="8" cy="8" r="6" {...stroke} />
          <path d="M8 4.8V8l2.2 1.6" {...stroke} />
        </svg>
      );
    case 'alert':
      return (
        <svg {...p}>
          <path d="M8 2l6.5 11.5h-13z" {...stroke} />
          <path d="M8 6.5v3" {...stroke} />
          <circle cx="8" cy="11.6" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'x':
      return (
        <svg {...p}>
          <path d="M4 4l8 8M12 4l-8 8" {...stroke} />
        </svg>
      );
    case 'lock':
      return (
        <svg {...p}>
          <rect x="3" y="7" width="10" height="7" rx="1.5" {...stroke} />
          <path d="M5.5 7V5a2.5 2.5 0 015 0v2" {...stroke} />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...p}>
          <path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5" {...stroke} />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...p}>
          <path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z" fill="currentColor" />
        </svg>
      );
    case 'info':
      return (
        <svg {...p}>
          <circle cx="8" cy="8" r="6" {...stroke} />
          <path d="M8 7.5v3.5" {...stroke} />
          <circle cx="8" cy="5" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'eye':
      return (
        <svg {...p}>
          <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" {...stroke} />
          <circle cx="8" cy="8" r="2" {...stroke} />
        </svg>
      );
    default:
      return (
        <svg {...p}>
          <circle cx="8" cy="8" r="3.5" fill="currentColor" />
        </svg>
      );
  }
}

/** A label with a tone and an icon. The text carries the meaning; colour and icon only reinforce it. */
export function Badge({ tone = 'neutral', glyph, children, className }: { tone?: Tone; glyph?: Glyph; children: ReactNode; className?: string }) {
  return (
    <span className={['ps-badge', `ps-badge--${tone}`, className].filter(Boolean).join(' ')}>
      {glyph ? <GlyphIcon glyph={glyph} /> : null}
      <span>{children}</span>
    </span>
  );
}

type StatusInfo = { label: string; tone: Tone; glyph: Glyph };

/**
 * Every status the market uses (SPEC §5–7; db enums): request, protection, escrow and outcome.
 * Unknown values fall back to a neutral pill showing the raw value.
 */
export const STATUS: Readonly<Record<string, StatusInfo>> = {
  // Requests
  open: { label: 'Open for bids', tone: 'info', glyph: 'clock' },
  cleared: { label: 'Cleared', tone: 'ok', glyph: 'check' },
  unfilled: { label: 'Unfilled, refunded', tone: 'neutral', glyph: 'x' },
  cancelled: { label: 'Cancelled', tone: 'neutral', glyph: 'x' },
  // Protections
  active: { label: 'Active', tone: 'ok', glyph: 'lock' },
  triggered: { label: 'Triggered', tone: 'accent', glyph: 'bolt' },
  not_triggered: { label: 'Not triggered', tone: 'neutral', glyph: 'dot' },
  expired: { label: 'Expired', tone: 'neutral', glyph: 'dot' },
  disputed: { label: 'Disputed', tone: 'danger', glyph: 'alert' },
  paid: { label: 'Payout sent', tone: 'ok', glyph: 'check' },
  // Escrows
  not_created: { label: 'Not created yet', tone: 'neutral', glyph: 'dot' },
  created: { label: 'Created, awaiting funds', tone: 'warn', glyph: 'clock' },
  funded: { label: 'Funded', tone: 'ok', glyph: 'lock' },
  released_to_backer: { label: 'Released to backer', tone: 'neutral', glyph: 'arrow' },
  paid_to_buyer: { label: 'Paid to buyer', tone: 'accent', glyph: 'arrow' },
  // Exposure (D24)
  exposure_declared: { label: 'Exposure declared, not verified', tone: 'warn', glyph: 'eye' },
  exposure_verified: { label: 'Exposure verified', tone: 'ok', glyph: 'check' },
};

export function statusInfo(status: string): StatusInfo {
  return STATUS[status] ?? { label: status.replace(/_/g, ' '), tone: 'neutral', glyph: 'dot' };
}

/** A status as a pill: icon + words. `label` overrides the default wording. */
export function StatusPill({ status, label, className }: { status: string; label?: ReactNode; className?: string }) {
  const s = statusInfo(status);
  return (
    <Badge tone={s.tone} glyph={s.glyph} className={['ps-pill', className].filter(Boolean).join(' ')}>
      {label ?? s.label}
    </Badge>
  );
}
