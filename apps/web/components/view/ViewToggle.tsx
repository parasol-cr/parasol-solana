'use client';
// The Commercial / Test switch (D34). Commercial shows the product as it will run; Test adds the test-network notice,
// the demo clock, test funds, operator links and the sample market.
import { useViewMode } from './ViewMode';

export function ViewToggle({ className = '' }: { className?: string }) {
  const { mode, setMode, pending } = useViewMode();
  return (
    <fieldset className={`ps-viewtoggle ${className}`} aria-label="View" aria-busy={pending || undefined}>
      {(
        [
          ['commercial', 'Commercial'],
          ['test', 'Test'],
        ] as const
      ).map(([value, label]) => (
        <label key={value}>
          <input type="radio" name="parasol-view" value={value} checked={mode === value} onChange={() => setMode(value)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
