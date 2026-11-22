/* eslint-disable @next/next/no-img-element */
// The Parasol mark from the founder's artwork (public/brand): an umbrella-tree sheltering an amber seedling.
// `size` is the height in px; the mark is 917:557. `tone="on-dark"` always uses the cream mark (header, footer,
// aubergine plates), `tone="on-light"` always uses the aubergine mark (cream plates); the default follows the theme: aubergine mark on light surfaces, cream mark on dark ones.
// Decorative unless `title` is given.

const RATIO = 917 / 557;

export function ParasolMark({ size = 24, title, tone = 'auto' }: { size?: number; title?: string; tone?: 'auto' | 'on-dark' | 'on-light' }) {
  const width = Math.round(size * RATIO);
  const common = { width, height: size, alt: title ?? '', 'aria-hidden': title ? undefined : true, decoding: 'async' as const };
  if (tone === 'on-dark') {
    return <img {...common} src="/brand/parasol-mark-on-dark.png" className="ps-mark" />;
  }
  if (tone === 'on-light') {
    return <img {...common} src="/brand/parasol-mark-on-light.png" className="ps-mark" />;
  }
  return (
    <span className="ps-mark ps-mark--auto" style={{ width, height: size }}>
      <img {...common} src="/brand/parasol-mark-on-light.png" className="ps-mark__light" />
      <img {...common} alt="" aria-hidden src="/brand/parasol-mark-on-dark.png" className="ps-mark__dark" />
    </span>
  );
}
