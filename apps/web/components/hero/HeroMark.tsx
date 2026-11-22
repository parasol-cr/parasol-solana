// The hero's Parasol mark (E11-S1): the original logo silhouette in two layers, never redrawn. The canopy is an alpha
// mask filled with --surface-card (the trust card's surface), the sprout keeps its original amber. It belongs to the
// hero and scrolls with it; the ambient rain skips the shelter under its canopy (data-weather-shelter).
export function HeroMark() {
  return (
    <div className="hero-mark" aria-hidden="true" data-weather-shelter="">
      <span className="hero-mark__canopy" />
      <span className="hero-mark__sprout" />
    </div>
  );
}
