// Clear the auction (E1-S3). Anyone may call it once the auction has ended; idempotent.
import { clearApi, parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { getEscrow } from '../../../../../lib/escrow';
import { notFound, nowSeconds, respond } from '../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  return respond('api/requests/:id/clear', async () => clearApi(await getDb(), getEscrow(), id, nowSeconds()));
}
