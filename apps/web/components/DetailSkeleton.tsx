// Shown at once while a detail page (request, protection) renders on the server. Next prefetches this boundary for
// links in view, so a click on a market card changes the screen immediately instead of waiting for the whole page.
export function DetailSkeleton({ label }: { label: string }) {
  return (
    <main className="ps-container ps-skeleton" aria-busy="true">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true">
        <span className="ps-skeleton__bar ps-skeleton__bar--eyebrow" />
        <span className="ps-skeleton__bar ps-skeleton__bar--title" />
        <span className="ps-skeleton__bar ps-skeleton__bar--line" />
        <div className="ps-skeleton__stats">
          <span className="ps-skeleton__block" />
          <span className="ps-skeleton__block" />
          <span className="ps-skeleton__block" />
        </div>
        <span className="ps-skeleton__block ps-skeleton__block--tall" />
      </div>
    </main>
  );
}
