// The market's key figures for the home screen (E12-S3). The test view adds the sample market (D34).
import { getDb } from '../../../lib/db';
import { addStats, marketStats, statsJson } from '../../../lib/market-stats';
import { getSampleMarket } from '../../../lib/sample-market';
import { viewModeFromRequest } from '../../../lib/view-mode';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req?: Request): Promise<Response> {
  try {
    const now = Math.floor(Date.now() / 1000);
    let stats = await marketStats(await getDb(), now);
    if (viewModeFromRequest(req) === 'test') stats = addStats(stats, await marketStats((await getSampleMarket()).db, now));
    return Response.json({ stats: statsJson(stats) });
  } catch (e) {
    console.error('[api/stats]', e);
    return Response.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
  }
}
