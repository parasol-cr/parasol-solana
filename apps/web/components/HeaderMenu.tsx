'use client';
// The header's links and sign-in. From tablet width down they fold behind a menu button.
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

export function HeaderMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  // Close after navigating, and on Escape.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        suppressHydrationWarning
        type="button"
        className="ps-menu-toggle"
        aria-expanded={open}
        aria-controls="ps-header-menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
        <span className="ps-menu-toggle__bars" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </button>
      <div id="ps-header-menu" className="ps-header__end" data-open={open ? 'true' : undefined}>
        {children}
      </div>
    </>
  );
}
