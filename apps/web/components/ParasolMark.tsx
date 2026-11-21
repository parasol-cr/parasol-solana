/** The Parasol mark: a canopy over a single stem. Decorative; give it a label where it stands alone. */
export function ParasolMark({ size = 24, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title} focusable="false">
      <path d="M3 15.5C3 8.6 8.8 3 16 3s13 5.6 13 12.5c-1.9-1.6-4.2-1.6-6.1 0-1.9-1.6-4.6-1.6-6.9 0-2.3-1.6-5-1.6-6.9 0-1.9-1.6-4.2-1.6-6.1 0z" fill="currentColor" />
      <path d="M16 15.5v10a3 3 0 01-6 0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
