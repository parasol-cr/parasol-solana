// The price map's points (home screen): open requests with their best funded bid, cleared ones with their clearing rate.
import { getDb } from '../../../lib/db';
import { listMarketApi } from '../../../lib/market-api';
import { listMarketWithSamples } from '../../../lib/sample-view';
import { viewModeFromRequest } from '../../../lib/view-mode';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req?: Request): Promise<Response> {
  try {
    const real = await listMarketApi(await getDb());
    // The test view adds the sample market (D34); the commercial view shows real requests only.
    const { status, body } = viewModeFromRequest(req) === 'test' ? await listMarketWithSamples(real) : real;
    return Response.json(body, { status });
  } catch (e) {
    console.error('[api/market]', e);
    return Response.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
  }
}
