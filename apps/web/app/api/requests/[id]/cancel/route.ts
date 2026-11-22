// Cancel a request before the first bid (E3-S2): the deposit escrow is released to the buyer.
import { cancelRequestApi, parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { getEscrow } from '../../../../../lib/escrow';
import { notFound, respond } from '../../../../../lib/respond';
import { actingWallet } from '../../../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  // Only the signed-in buyer may cancel (wallet login: the session proves the buyer's signature).
  const who = actingWallet(req, 'buyer');
  if ('denied' in who) return who.denied;
  return respond('api/requests/:id/cancel', async () => cancelRequestApi(await getDb(), getEscrow(), id, who.actor));
}
