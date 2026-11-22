// Challenges to a protection's posted outcome (E4-S4, SPEC §7). Anyone may file one during the dispute window.
import { parseId } from '../../../../../lib/auction-api';
import { getDb } from '../../../../../lib/db';
import { listDisputesApi, submitDisputeApi } from '../../../../../lib/disputes-api';
import { disputeWindowSeconds } from '../../../../../lib/ops-config';
import { notFound, readJson, respond, ruleNow } from '../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Protection');
  return respond('api/protections/:id/disputes', async () => listDisputesApi(await getDb(), id));
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const id = parseId((await ctx.params).id);
  if (id === undefined) return notFound('Protection');
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/protections/:id/disputes', async () => submitDisputeApi(await getDb(), id, body.json, await ruleNow(), disputeWindowSeconds()));
}
