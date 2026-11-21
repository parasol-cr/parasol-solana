import type { ReactNode } from 'react';
import { GlyphIcon, type Glyph } from './Badge';

type CalloutTone = 'warn' | 'info' | 'danger' | 'ok';
const GLYPH: Record<CalloutTone, Glyph> = { warn: 'alert', info: 'info', danger: 'x', ok: 'check' };

/** A highlighted note (basis risk, errors, confirmations). The title states the kind in words. */
export function Callout({
  tone = 'warn',
  title,
  children,
  role,
  className,
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  children: ReactNode;
  role?: 'alert' | 'status' | 'note';
  className?: string;
}) {
  return (
    <div className={['ps-callout', tone !== 'warn' ? `ps-callout--${tone}` : '', className].filter(Boolean).join(' ')} role={role}>
      <GlyphIcon glyph={GLYPH[tone]} size={18} />
      <div>
        {title ? <strong>{title} </strong> : null}
        {children}
      </div>
    </div>
  );
}
