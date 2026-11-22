import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm' | 'lg';

type Common = { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode };

const cls = (variant: ButtonVariant, size: ButtonSize, extra?: string) =>
  ['ps-btn', `ps-btn--${variant}`, `ps-btn--${size}`, extra].filter(Boolean).join(' ');

/** A real `<button>`. Pass `busy` to show progress; the label stays readable and the button is disabled. */
export function Button({
  variant = 'primary',
  size = 'md',
  busy = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: Common & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button suppressHydrationWarning {...rest} type={type} className={cls(variant, size, className)} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <span className="ps-btn__spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** A link styled as a button, for navigation. Internal hrefs use next/link. */
export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...rest
}: Common & { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const c = cls(variant, size, className);
  if (/^https?:\/\//.test(href)) {
    return (
      <a {...rest} href={href} className={c}>
        {children}
      </a>
    );
  }
  return (
    <Link {...rest} href={href} className={c}>
      {children}
    </Link>
  );
}
