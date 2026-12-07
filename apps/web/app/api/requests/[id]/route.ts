// Request detail (SPEC §9 screen 3).
import { getRequestDetailApi, parseId } from '../../../../lib/auction-api';
import { getDb } from '../../../../lib/db';
import { dbForRequest } from '../../../../lib/sample-view';
import { viewModeFromRequest } from '../../../../lib/view-mode';
import { isDemoDetail } from '../../../../lib/demo-view';
import { notFound, respond, ruleNow } from '../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  return respond('api/requests/:id', async () => {
    // Sample requests (D34) answer only in the test view, from the sample market's database.
    const source = await dbForRequest(id, viewModeFromRequest(req), getDb);
    if (!source) return { status: 404, body: { error: 'Request not found.' } };
    const res = await getRequestDetailApi(source.db, id, source.sample ? Math.floor(Date.now() / 1000) : await ruleNow());
    // A demo request (D36) exists only in the test view; the commercial view never shows one.
    if (isDemoDetail(res) && viewModeFromRequest(req) !== 'test') return { status: 404, body: { error: 'Request not found.' } };
    return source.sample && res.status === 200 ? { ...res, body: { ...(res.body as object), sample: true } } : res;
  });
}
