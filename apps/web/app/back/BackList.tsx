'use client';
// Open requests as a backer reads them: what is asked for, the highest rate and the time left, with a way to bid.
import { useEffect, useState } from 'react';
import { Badge } from '../../components/Badge';
import { ButtonLink } from '../../components/Button';
import { Callout } from '../../components/Callout';
import { Money, Rate } from '../../components/Money';
import { formatDuration } from '../../components/format';
import { useViewMode } from '../../components/view/ViewMode';
import { useRuleNow } from '../_demo/useDemoClock';

type Open = { id: string; templateId: string; limit: string; maxRateBps: number; auctionEnd: number; exposure: { kind: string }; sample?: boolean };
const RISK: Record<string, string> = { 'rain.rolling_max': 'Rain', 'wildfire.perimeter': 'Wildfire' };
const KIND: Record<string, string> = { home: 'Home', farm: 'Farm', business: 'Business' };

export function BackList() {
  const { mode } = useViewMode();
  const now = useRuleNow(30_000);
  const [items, setItems] = useState<Open[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch('/api/requests', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error('request list unavailable');
        const j = (await r.json()) as { requests: Open[] };
        if (live) setItems(j.requests);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [mode]);

  if (failed) {
    return (
      <Callout tone="danger" title="Could not load open requests." role="alert">
        Reload the page to try again.
      </Callout>
    );
  }
  if (!items) return <p role="status">Loading open requests…</p>;
  // Samples run on real time; real requests on the rule clock (D29).
  const open = items.filter((r) => r.sample || r.auctionEnd > now);
  if (open.length === 0) {
    return (
      <Callout tone="info" title="No request is open for bids right now.">
        New requests appear here as soon as a buyer lists one and funds its deposit.
      </Callout>
    );
  }
  return (
    <ul className="back__list">
      {open.map((r) => (
        <li key={r.id} className="back__item">
          <div className="back__tags">
            <Badge tone="info">{RISK[r.templateId] ?? 'Risk'}</Badge>
            {r.sample ? <Badge tone="neutral">Sample</Badge> : null}
          </div>
          <h3>
            {KIND[r.exposure.kind] ?? 'Asset'} protection #{r.id}
          </h3>
          <dl className="back__facts">
            <div>
              <dt>Capital wanted</dt>
              <dd>
                <Money value={r.limit} maxFraction={0} />
              </dd>
            </div>
            <div>
              <dt>Up to</dt>
              <dd>
                <Rate bps={r.maxRateBps} />
              </dd>
            </div>
            <div>
              <dt>Auction</dt>
              <dd>{r.auctionEnd > now ? `${formatDuration(r.auctionEnd - now)} left` : 'Open'}</dd>
            </div>
          </dl>
          <ButtonLink href={`/requests/${r.id}#ticket`} variant={r.sample ? 'secondary' : 'primary'}>
            {r.sample ? 'Practise a bid' : 'View and bid'}
          </ButtonLink>
        </li>
      ))}
    </ul>
  );
}
