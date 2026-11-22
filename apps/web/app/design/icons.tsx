// Hazard icons proposed for the shared glyph set (DESIGN.md §8): 16 px grid, 2 px round stroke, currentColor.
export type Hazard = 'wildfire' | 'rain' | 'quake';

export function HazardIcon({ hazard, size = 16 }: { hazard: Hazard; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true, focusable: false } as const;
  const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  if (hazard === 'wildfire') {
    return (
      <svg {...p}>
        <path d="M8 14.5c-2.8 0-4.5-1.9-4.5-4.3 0-2.6 2.2-3.9 2.6-6.7 1.6.9 2.4 2.4 2.4 3.6.6-.4 1-1.2 1.1-2 1.6 1.3 2.9 3 2.9 5.1 0 2.4-1.7 4.3-4.5 4.3z" {...s} />
      </svg>
    );
  }
  if (hazard === 'rain') {
    return (
      <svg {...p}>
        <path d="M8 1.8c2.4 3.1 4.3 5.5 4.3 8a4.3 4.3 0 01-8.6 0c0-2.5 1.9-4.9 4.3-8z" {...s} />
      </svg>
    );
  }
  return (
    <svg {...p}>
      <path d="M1 8.5h2.5l1.5-4 2.5 9 2.2-7 1.3 2h4" {...s} />
    </svg>
  );
}

export const HAZARDS: ReadonlyArray<{ id: Hazard; label: string; colour: string }> = [
  { id: 'rain', label: 'Rain', colour: 'var(--chart-1)' },
  { id: 'wildfire', label: 'Wildfire', colour: 'var(--chart-2)' },
  { id: 'quake', label: 'Earthquake', colour: 'var(--chart-3)' },
];
