// POST /api/ops/settlements: runs the settlement step for one protection (E1-S5). Idempotent.
// Releases to backers are signed by the resolver; payouts to the buyer are queued for the arbiter (D22).
import { getDb } from '../../../../lib/db';
import { ruleNow } from '../../../../lib/demo-clock';
import { getEscrow } from '../../../../lib/escrow';
import { settleApi } from '../../../../lib/ops-api';
import { disputeWindowSeconds, isResolverRequest } from '../../../../lib/ops-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  if (!isResolverRequest(req)) return Response.json({ error: 'Resolver token required.' }, { status: 401 });
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'The request body must be JSON.' }, { status: 400 });
  }
  try {
    const { status, body } = await settleApi(await getDb(), getEscrow(), json, await ruleNow(), disputeWindowSeconds());
    return Response.json(body, { status });
  } catch (e) {
    console.error('[api/ops/settlements]', e);
    return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
  }
}
