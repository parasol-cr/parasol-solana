import type { ReactNode } from 'react';
import { ParasolMark } from './ParasolMark';

/** What to show when a list has nothing in it yet: say why, and what to do next. */
export function EmptyState({
  title,
  children,
  action,
  icon,
  headingLevel = 3,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  headingLevel?: 2 | 3 | 4;
  className?: string;
}) {
  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  return (
    <div className={['ps-empty', className].filter(Boolean).join(' ')}>
      <div className="ps-empty__icon" aria-hidden="true">
        {icon ?? <ParasolMark size={28} />}
      </div>
      <H className="ps-empty__title">{title}</H>
      {children ? <div className="ps-empty__body">{children}</div> : null}
      {action ? <div className="ps-empty__action">{action}</div> : null}
    </div>
  );
}
