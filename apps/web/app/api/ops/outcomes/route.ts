// POST /api/ops/outcomes: the resolver posts a protection's outcome from stored public data (E1-S4).
// Protected by RESOLVER_TOKEN (server env only).
import { getDb } from '../../../../lib/db';
import { ruleNow } from '../../../../lib/demo-clock';
import { loadFixtures } from '../../../../lib/fixtures';
import { postOutcomeApi } from '../../../../lib/ops-api';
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
    const { status, body } = await postOutcomeApi(await getDb(), json, await ruleNow(), loadFixtures(), disputeWindowSeconds());
    return Response.json(body, { status });
  } catch (e) {
    console.error('[api/ops/outcomes]', e);
    return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
  }
}
