// POST /api/ops/disputes: records the arbiter's decision on a protection's open challenges (E4-S4, D22).
import { getDb } from '../../../../lib/db';
import { decideDisputesApi } from '../../../../lib/disputes-api';
import { isResolverRequest } from '../../../../lib/ops-config';
import { readJson, respond, ruleNow } from '../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  if (!isResolverRequest(req)) return Response.json({ error: 'Resolver token required.' }, { status: 401 });
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/ops/disputes', async () => decideDisputesApi(await getDb(), body.json, await ruleNow()));
}
