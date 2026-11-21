import type { HTMLAttributes, ReactNode } from 'react';

type Tag = 'section' | 'article' | 'div' | 'aside';

/**
 * A surface that groups related content. With `title`, the heading labels the region.
 * `headingLevel` keeps the page outline right (default h2).
 */
export function Card({
  as: As = 'section',
  title,
  eyebrow,
  description,
  actions,
  headingLevel = 2,
  headingId,
  tone = 'default',
  className,
  children,
  ...rest
}: {
  as?: Tag;
  title?: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  headingLevel?: 2 | 3 | 4;
  headingId?: string;
  tone?: 'default' | 'sunken' | 'accent';
  children?: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4';
  const hid = title ? headingId : undefined;
  return (
    <As {...rest} className={['ps-card', tone !== 'default' ? `ps-card--${tone}` : '', className].filter(Boolean).join(' ')} aria-labelledby={rest['aria-labelledby'] ?? hid}>
      {title || actions || eyebrow ? (
        <header className="ps-card__head">
          <div>
            {eyebrow ? <span className="ps-eyebrow">{eyebrow}</span> : null}
            {title ? (
              <H className="ps-card__title" id={hid}>
                {title}
              </H>
            ) : null}
            {description ? <p className="ps-card__desc">{description}</p> : null}
          </div>
          {actions ? <div className="ps-card__actions">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </As>
  );
}
