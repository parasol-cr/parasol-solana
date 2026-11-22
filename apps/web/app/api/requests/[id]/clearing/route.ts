// Published clearing inputs, result and SHA-256 of their canonical JSON (E1-S3, SPEC §1 invariant 6).
import { getClearingApi, parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { notFound, respond } from '../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Clearing result');
  return respond('api/requests/:id/clearing', async () => getClearingApi(await getDb(), id));
}
