// Submits the backer-signed bid funding; the bid joins the book (E1-S2).
import { confirmBidApi, parseId } from '../../../../../../../lib/auction-api';
import { getDb } from '../../../../../../../lib/db';
import { getEscrow } from '../../../../../../../lib/escrow';
import { notFound, readJson, respond, ruleNow } from '../../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, ctx: { params: Promise<{ id: string; bidId: string }> }): Promise<Response> {
  const p = await ctx.params;
  const id = parseId(p.id);
  const bidId = parseId(p.bidId);
  if (id === undefined || bidId === undefined) return notFound('Bid');
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/requests/:id/bids/:bidId/confirm', async () =>
    confirmBidApi(await getDb(), getEscrow(), id, bidId, body.json, await ruleNow()),
  );
}
