// Request detail / bid screen (SPEC §9 screen 3; E1-S2, E1-S3). Data comes from the same function as
// GET /api/requests/:id; the client component refreshes through that route after each action.
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getRequestDetailApi, parseId } from '../../../lib/auction-api';
import { getDb } from '../../../lib/db';
import { ruleNow } from '../../../lib/demo-clock';
import { historyForRequest } from '../../../lib/market-history';
import { RequestDetail, type RequestDetailData } from './_components/RequestDetail';
import { RiskBrief, RiskBriefLoading } from './_components/RiskBrief';

export const dynamic = 'force-dynamic';

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (id === undefined) notFound();
  const res = await getRequestDetailApi(await getDb(), id, await ruleNow());
  if (res.status !== 200) notFound();
  const initial = res.body as RequestDetailData;
  const r = initial.request;
  // History from the same facts the risk brief reads (E8); it does not change while the page is open.
  const hr = { templateId: r.templateId, lat: Number(r.lat), lon: Number(r.lon), params: r.params ?? {}, threshold: r.threshold };
  const history = historyForRequest(hr);
  // The risk brief (E8) streams in on its own so an AI call never delays the bid screen.
  const brief = (
    <Suspense fallback={<RiskBriefLoading />}>
      <RiskBrief id={id} request={hr} />
    </Suspense>
  );
  return <RequestDetail initial={initial} history={history} brief={brief} />;
}
