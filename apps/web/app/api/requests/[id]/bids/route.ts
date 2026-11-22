// Place a bid (E1-S2): validates, creates the bid's own escrow (D19), returns the unsigned fund transaction.
import { placeBidApi, parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { getEscrow } from '../../../../../lib/escrow';
import { notFound, readJson, respond, ruleNow } from '../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Request');
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/requests/:id/bids', async () => placeBidApi(await getDb(), getEscrow(), id, body.json, await ruleNow()));
}
