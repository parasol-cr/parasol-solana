'use client';
// Section entrances (E11-T1): elements marked [data-reveal], and the children of [data-reveal-group] (staggered),
// fade in with a short upward offset when they enter the viewport. The hidden state only exists once this script
// has set html.js-reveal and only without prefers-reduced-motion (globals.css), so content stays visible if the
// script fails or motion is reduced. Opacity and transform only: no layout shift. Each element animates once.
import { useEffect } from 'react';

const SELECTOR = '[data-reveal], [data-reveal-group] > *';

export function RevealOnScroll() {
  useEffect(() => {
    const root = document.documentElement;
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.parentElement?.hasAttribute('data-reveal-group')) {
          el.style.setProperty('--reveal-i', String(Math.min(Array.prototype.indexOf.call(el.parentElement.children, el), 6)));
        }
        // Already on screen (the first view, or content streamed in view): reveal now rather than wait for a scroll.
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.92 && r.bottom > 0) {
          el.classList.add('is-in');
          return;
        }
        io.observe(el);
      });
    };
    scan();
    root.classList.add('js-reveal');
    // Client navigation and late content (lists that load) bring new elements.
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      root.classList.remove('js-reveal');
    };
  }, []);
  return null;
}
