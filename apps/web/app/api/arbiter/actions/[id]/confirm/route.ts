// Submits the arbiter-signed resolution and records it (D22).
import { confirmArbiterActionApi } from '../../../../../../lib/arbiter-api';
import { parseId } from '../../../../../../lib/auction-api';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { notFound, readJson, respond } from '../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Arbiter action');
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/arbiter/actions/:id/confirm', async () => confirmArbiterActionApi(await getDb(), getEscrow(), id, body.json));
}
