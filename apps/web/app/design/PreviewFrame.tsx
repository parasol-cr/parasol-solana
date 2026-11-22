'use client';
import { useState, type ReactNode } from 'react';

type Mode = 'system' | 'light' | 'dark';

/** Wraps the preview in the proposed token scope and lets the reviewer flip light / dark / system. */
export function PreviewFrame({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('system');
  return (
    <div className="pds" data-mode={mode === 'system' ? undefined : mode}>
      <div className="pds-bar">
        <div className="ps-container pds-bar__inner">
          <p className="pds-bar__note">
            Proposal for approval. Only this page uses the new tokens; the rest of the app keeps its current look.
          </p>
          <div className="pds-seg" role="group" aria-label="Theme">
            {(['system', 'light', 'dark'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m === 'system' ? 'System' : m === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

/** The one authored moment: the clearing price settles once. Replay to see it; reduced motion makes it instant. */
export function SettleDemo() {
  const [off, setOff] = useState(false);
  const replay = () => {
    setOff(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setOff(false)));
  };
  return (
    <div>
      <strong>Clearing settles · 320 ms</strong>
      <span className="ps-muted">ease-out (0.22, 1, 0.36, 1), once per clearing.</span>
      <div className="pds-settle" data-off={off}>
        <span />
      </div>
      <button type="button" className="ps-btn ps-btn--secondary ps-btn--sm" onClick={replay}>
        Replay
      </button>
    </div>
  );
}
