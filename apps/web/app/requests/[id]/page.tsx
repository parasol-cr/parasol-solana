// Request detail / bid screen (SPEC §9 screen 3; E1-S2, E1-S3). Data comes from the same function as
// GET /api/requests/:id; the client component refreshes through that route after each action.
import { notFound } from 'next/navigation';
import { getRequestDetailApi, parseId } from '../../../lib/auction-api';
import { getDb } from '../../../lib/db';
import { ruleNow } from '../../../lib/demo-clock';
import { RequestDetail, type RequestDetailData } from './_components/RequestDetail';

export const dynamic = 'force-dynamic';

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (id === undefined) notFound();
  const res = await getRequestDetailApi(await getDb(), id, await ruleNow());
  if (res.status !== 200) notFound();
  return <RequestDetail initial={res.body as RequestDetailData} />;
}
