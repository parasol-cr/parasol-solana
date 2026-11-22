// Place a bid (E1-S2): validates, creates the bid's own escrow (D19), returns the unsigned fund transaction.
import { placeBidApi, parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { getEscrow } from '../../../../../lib/escrow';
import { notFound, readJson, respond, ruleNow } from '../../../../../lib/respond';
import { sessionAddress, walletGate } from '../../../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  const body = await readJson(req);
  if ('error' in body) return body.error;
  // The backer is the signed-in wallet (wallet login); funding still needs that wallet's signature.
  const denied = walletGate(req, (body.json as { backer?: unknown } | null)?.backer, 'backer');
  if (denied) return denied;
  const signedIn = sessionAddress(req);
  if (signedIn && body.json && typeof body.json === 'object' && !('backer' in body.json)) (body.json as Record<string, unknown>).backer = signedIn;
  return respond('api/requests/:id/bids', async () => placeBidApi(await getDb(), getEscrow(), id, body.json, await ruleNow()));
}
