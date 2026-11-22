// A fresh unsigned fund transaction for a bid that is not funded yet (XDRs expire within minutes).
import { parseId, prepareBidFundApi } from '../../../../../../../lib/auction-api';
import { getDb } from '../../../../../../../lib/db';
import { getEscrow } from '../../../../../../../lib/escrow';
import { notFound, respond, ruleNow } from '../../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string; bidId: string }> }): Promise<Response> {
  const p = await ctx.params;
  const id = parseId(p.id);
  const bidId = parseId(p.bidId);
  if (id === undefined || bidId === undefined) return notFound('Bid');
  return respond('api/requests/:id/bids/:bidId/fund', async () => prepareBidFundApi(await getDb(), getEscrow(), id, bidId, await ruleNow()));
}
