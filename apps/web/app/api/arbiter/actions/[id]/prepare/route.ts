// A fresh unsigned resolution for the arbiter's wallet (D22, D27).
import { prepareArbiterActionApi } from '../../../../../../lib/arbiter-api';
import { parseId } from '../../../../../../lib/auction-api';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { notFound, respond } from '../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Arbiter action');
  return respond('api/arbiter/actions/:id/prepare', async () => prepareArbiterActionApi(await getDb(), getEscrow(), id));
}
