// Request detail (SPEC §9 screen 3).
import { getRequestDetailApi, parseId } from '../../../../lib/auction-api';
import { getDb } from '../../../../lib/db';
import { notFound, nowSeconds, respond } from '../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  return respond('api/requests/:id', async () => getRequestDetailApi(await getDb(), id, nowSeconds()));
}
