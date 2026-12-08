'use client';
// Market at a glance on the home screen (E12-S3): key figures and new requests per day over the last 30 days, read
// from GET /api/stats. In the test view the figures include the sample market (D34).
import { useEffect, useState } from 'react';
import { Stat, StatGroup } from '../components/Stat';
import { Money, Rate } from '../components/Money';
import { useViewMode } from '../components/view/ViewMode';
import type { MarketStatsJson } from '../lib/market-stats';

function ActivityBars({ perDay }: { perDay: number[] }) {
  const max = Math.max(1, ...perDay);
  const total = perDay.reduce((a, b) => a + b, 0);
  const W = 300;
  const H = 64;
  const gap = 2;
  const bw = (W - gap * (perDay.length - 1)) / perDay.length;
  return (
    <figure className="home-pulse__activity">
      <figcaption>
        <strong>{total}</strong> requests listed in the last {perDay.length} days
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Requests listed per day over the last ${perDay.length} days: ${perDay.join(', ')}`}>
        {perDay.map((n, i) => {
          const h = n === 0 ? 2 : Math.max(4, (n / max) * (H - 4));
          return <rect key={i} x={i * (bw + gap)} y={H - h} width={bw} height={h} rx={1.5} className={n === 0 ? 'is-empty' : undefined} />;
        })}
      </svg>
      <div className="home-pulse__axis" aria-hidden="true">
        <span>{perDay.length} days ago</span>
        <span>Today</span>
      </div>
    </figure>
  );
}

export function MarketPulse() {
  const { mode } = useViewMode();
  const [stats, setStats] = useState<MarketStatsJson | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/stats', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { stats?: MarketStatsJson } | null) => {
        if (live) setStats(j?.stats ?? null);
      })
      .catch(() => live && setStats(null));
    return () => {
      live = false;
    };
  }, [mode]);

  if (!stats) return null; // an enhancement: the market below works without it
  return (
    <section className="home-pulse" aria-labelledby="pulse" data-reveal>
      <div className="home-pulse__head">
        <span className="ps-eyebrow">Market at a glance</span>
        <h2 id="pulse">{mode === 'test' ? 'Figures including the sample listings' : 'Figures from the order book and the escrows'}</h2>
      </div>
      <div className="home-pulse__body">
        <StatGroup label="Market figures" className="home-pulse__stats">
          <Stat label="Open requests" href="#open-requests" value={stats.openRequests} hint={<><Money value={stats.openLimit} maxFraction={0} /> of limit asked for</>} />
          <Stat label="Capital locked by backers" href="/back" value={<Money value={stats.fundedCapacity} maxFraction={0} />} hint="in funded bid escrows" />
          <Stat label="Active protections" value={stats.activeProtections} hint={<><Money value={stats.protectedAmount} maxFraction={0} /> protected</>} />
          <Stat
            label="Average clearing rate"
            href="#open-requests"
            value={stats.avgClearingRateBps === null ? '—' : <Rate bps={stats.avgClearingRateBps} suffix={null} />}
            hint="a year, weighted by limit"
          />
          <Stat label="Backers" href="/back" value={stats.backers} hint="distinct wallets with capital at work" />
          <Stat
            label="Settled"
            value={stats.settledProtections}
            hint={stats.triggeredProtections > 0 ? <>{stats.triggeredProtections} paid out · <Money value={stats.paidOut} maxFraction={0} /></> : 'no trigger yet'}
          />
        </StatGroup>
        <ActivityBars perDay={stats.listedPerDay} />
      </div>
    </section>
  );
}
