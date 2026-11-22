// Withdraw a bid before the auction ends (E3-S1): the bid's escrow is released to its backer.
import { parseId, withdrawBidApi } from '../../../../../../lib/auction-api';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { notFound, respond, ruleNow } from '../../../../../../lib/respond';
import { actingWallet } from '../../../../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string; bidId: string }> }): Promise<Response> {
  const p = await ctx.params;
  const id = parseId(p.id);
  const bidId = parseId(p.bidId);
  if (id === undefined || bidId === undefined) return notFound('Bid');
  // Only the signed-in backer may withdraw (wallet login).
  const who = actingWallet(req, 'backer');
  if ('denied' in who) return who.denied;
  return respond('api/requests/:id/bids/:bidId', async () =>
    withdrawBidApi(await getDb(), getEscrow(), id, bidId, who.actor, await ruleNow()),
  );
}
