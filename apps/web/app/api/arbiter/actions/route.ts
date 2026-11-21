// Resolutions waiting for the arbiter's signature (D22). Listed by /ops/arbiter.
import { listArbiterActionsApi } from '../../../../lib/arbiter-api';
import { getDb } from '../../../../lib/db';
import { respond } from '../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  const status = new URL(req.url).searchParams.get('status');
  return respond('api/arbiter/actions', async () => listArbiterActionsApi(await getDb(), status));
}
