'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: 'Market' },
  { href: '/back', label: 'Back a request' },
  { href: '/templates', label: 'Templates' },
] as const;

export function NavLinks() {
  const path = usePathname() ?? '/';
  const current = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <nav aria-label="Main" className="ps-nav">
      <ul>
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="ps-nav__link" aria-current={current(l.href) ? 'page' : undefined}>
              {l.label}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/request/new" className="ps-btn ps-btn--primary ps-btn--sm" aria-current={current('/request/new') ? 'page' : undefined}>
            Request protection
          </Link>
        </li>
      </ul>
    </nav>
  );
}
