// POST /api/demo/requests/:id/weather { scenario: "storm" | "calm" }: simulates the season on a demo protection,
// marked SIMULATED, and settles it (D36). Test view only.
import { parseId } from '../../../../../../lib/auction-api';
import { demoGuard, demoWeather } from '../../../../../../lib/demo';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { readJson, respond } from '../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/demo/weather', async () => {
    const denied = demoGuard(req);
    if (denied) return denied;
    const id = parseId((await ctx.params).id);
    if (id === undefined) return { status: 404, body: { error: 'Demo request not found.' } };
    const scenario = (body.json as { scenario?: unknown }).scenario;
    if (scenario !== 'storm' && scenario !== 'calm') return { status: 400, body: { error: 'Send { "scenario": "storm" } or { "scenario": "calm" }.' } };
    return demoWeather(await getDb(), getEscrow(), id, scenario, Math.floor(Date.now() / 1000));
  });
}
