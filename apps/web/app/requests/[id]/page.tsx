// Request detail / bid screen (SPEC §9 screen 3; E1-S2, E1-S3). Data comes from the same function as
// GET /api/requests/:id; the client component refreshes through that route after each action.
import { Suspense } from 'react';
import { Streamed } from '../../../components/i18n/Language';
import { notFound } from 'next/navigation';
import { getRequestDetailApi, parseId } from '../../../lib/auction-api';
import { getDb } from '../../../lib/db';
import { ruleNow } from '../../../lib/demo-clock';
import { historyForRequest } from '../../../lib/market-history';
import { dbForRequest, realRequestOpenForBids } from '../../../lib/sample-view';
import { getViewMode } from '../../../lib/view-mode-server';
import { isDemoDetail } from '../../../lib/demo-view';
import { demoParticipants } from '../../../lib/demo-config';
import { DemoPanel } from './_components/DemoPanel';
import '../../demo/demo.css';
import { RequestDetail, type RequestDetailData } from './_components/RequestDetail';
import { RiskBrief, RiskBriefLoading } from './_components/RiskBrief';

export const dynamic = 'force-dynamic';

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (id === undefined) notFound();
  // A sample request (D34) only exists in the test view and reads the sample market's own database.
  const source = await dbForRequest(id, await getViewMode(), getDb);
  if (!source) notFound();
  // A sample page points judges to a real request; a database problem only drops the link's target. Started here so
  // this query runs alongside the detail read instead of after it.
  const realOpen = source.sample
    ? getDb().then(async (db) => realRequestOpenForBids(db, await ruleNow())).catch(() => undefined)
    : Promise.resolve(undefined);
  const res = await getRequestDetailApi(source.db, id, source.sample ? Math.floor(Date.now() / 1000) : await ruleNow());
  if (res.status !== 200) notFound();
  // A demo request (D36) exists only in the test view; the commercial view never shows one.
  const demo = isDemoDetail(res);
  if (demo && (await getViewMode()) !== 'test') notFound();
  const initial = { ...(res.body as RequestDetailData), ...(source.sample ? { sample: true } : {}) };
  const realOpenId = await realOpen;
  const r = initial.request;
  // History from the same facts the risk brief reads (E8); it does not change while the page is open.
  const hr = { templateId: r.templateId, lat: Number(r.lat), lon: Number(r.lon), params: r.params ?? {}, threshold: r.threshold };
  const history = historyForRequest(hr);
  // The risk brief (E8) streams in on its own so an AI call never delays the bid screen.
  const brief = (
    <Suspense fallback={<Streamed><RiskBriefLoading /></Streamed>}>
      <Streamed><RiskBrief id={id} request={hr} sample={source.sample} /></Streamed>
    </Suspense>
  );
  const detail = <RequestDetail initial={initial} history={history} brief={brief} realOpenId={realOpenId} />;
  // The guided demo steps (D36), only on a demo request, which only the test view reaches.
  const participants = demo ? demoParticipants() : undefined;
  if (!participants) return detail;
  return (
    <>
      <DemoPanel initial={initial} participants={participants} />
      {detail}
    </>
  );
}
