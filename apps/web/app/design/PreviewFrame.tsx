'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

type Mode = 'system' | 'light' | 'dark';

/**
 * Wraps the reference page, lets the reviewer flip light / dark / system, and plays each
 * [data-reveal] block when it scrolls into view (charts build, panels rise). With reduced motion the content is
 * simply there; "Show motion" overrides that for review only.
 */
export function PreviewFrame({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('system');
  const [forceMotion, setForceMotion] = useState(false);
  const [reduced, setReduced] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // The toggle previews the whole app: it sets data-theme on <html>, which globals.css honours both ways.
  useEffect(() => {
    const html = document.documentElement;
    if (mode === 'system') delete html.dataset.theme;
    else html.dataset.theme = mode;
    return () => {
      delete html.dataset.theme;
    };
  }, [mode]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.dataset.js = 'true';
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).dataset.in = 'true';
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.15 },
    );
    el.querySelectorAll('[data-reveal]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);

  /** Replays every reveal on the page, so the motion can be reviewed again. */
  const replay = () => {
    const el = root.current;
    if (!el) return;
    const nodes = [...el.querySelectorAll<HTMLElement>('[data-reveal]')];
    nodes.forEach((n) => delete n.dataset.in);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        nodes.forEach((n) => {
          const r = n.getBoundingClientRect();
          if (r.top < window.innerHeight && r.bottom > 0) n.dataset.in = 'true';
          else {
            const io = new IntersectionObserver(([e], obs) => {
              if (e?.isIntersecting) {
                n.dataset.in = 'true';
                obs.disconnect();
              }
            });
            io.observe(n);
          }
        });
      }),
    );
  };

  return (
    <div ref={root} className="pds" data-motion={forceMotion ? 'force' : undefined}>
      <div className="pds-bar">
        <div className="ps-container pds-bar__inner">
          <p className="pds-bar__note">
            Reference for builders. Tokens live in app/globals.css; the theme switch applies to the whole page.
          </p>
          <div className="pds-bar__tools">
            <div className="pds-seg" role="group" aria-label="Theme">
              {(['system', 'light', 'dark'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
            <button type="button" className="ps-btn ps-btn--secondary ps-btn--sm" onClick={replay}>
              Replay motion
            </button>
          </div>
        </div>
        {reduced ? (
          <div className="ps-container pds-bar__reduced">
            <p>
              Your device asks for reduced motion, so this page shows no animation (that is the intended behaviour).{' '}
              <label>
                <input type="checkbox" checked={forceMotion} onChange={(e) => setForceMotion(e.target.checked)} /> Show motion anyway, for review
              </label>
            </p>
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The signature moment: the clearing price settles once. Replay to see it; reduced motion makes it instant. */
export function SettleDemo() {
  const [off, setOff] = useState(false);
  const replay = () => {
    setOff(true);
    window.setTimeout(() => setOff(false), 60);
  };
  return (
    <div>
      <strong>Clearing settles · 700 ms</strong>
      <span className="ps-muted">The price line lands, then the figure resolves. Once per clearing.</span>
      <div className="pds-settle" data-off={off}>
        <span />
        <i className="pds-settle__tick" />
      </div>
      <p className="pds-settle__fig pds-num" data-off={off}>
        5.20<span className="pds-unit">% a year</span>
      </p>
      <button type="button" className="ps-btn ps-btn--secondary ps-btn--sm" onClick={replay}>
        Replay
      </button>
    </div>
  );
}

/** Hover and press samples for the motion section. */
export function MotionSamples() {
  return (
    <>
      <div className="pds-motion__sample pds-lift" tabIndex={0}>
        <strong>Hover · 200 ms</strong>
        <span className="ps-muted">Cards and rows lift 2 px and gain shadow. Hover or focus me.</span>
      </div>
      <div className="pds-motion__sample">
        <strong>Press · 120 ms</strong>
        <span className="ps-muted">Buttons sink to 98 %.</span>
        <div className="pds-row" style={{ marginTop: 'var(--s-2)', marginBottom: 0 }}>
          <button type="button" className="ps-btn ps-btn--primary ps-btn--sm">
            Press me
          </button>
        </div>
      </div>
    </>
  );
}
