// The price map's points (home screen): open requests with their best funded bid, cleared ones with their clearing rate.
import { getDb } from '../../../lib/db';
import { listMarketApi } from '../../../lib/market-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  try {
    const { status, body } = await listMarketApi(await getDb());
    return Response.json(body, { status });
  } catch (e) {
    console.error('[api/market]', e);
    return Response.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
  }
}
