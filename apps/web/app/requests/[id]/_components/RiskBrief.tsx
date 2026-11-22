// Risk brief card for the request page (SPEC §8, D17, E8). Server component: the AI call (when a key is set) runs on
// the server and streams in under a Suspense boundary, so the bid screen never waits for it.
import { getDb } from '../../../../lib/db';
import type { HistoryRequest } from '../../../../lib/market-history';
import { riskBriefFor } from '../../../../lib/risk-brief';
import { RiskBriefCard, RiskBriefShell } from './RiskBriefCard';

export function RiskBriefLoading() {
  return (
    <RiskBriefShell>
      <p className="rq-brief__text" role="status">
        Loading the risk brief…
      </p>
    </RiskBriefShell>
  );
}

export async function RiskBrief({ id, request }: { id: bigint; request: HistoryRequest }) {
  return <RiskBriefCard view={await riskBriefFor(await getDb(), id, request)} />;
}
