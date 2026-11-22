// The test-network demo clock (D29, pending approval). Logic in lib/demo-clock-api.ts.
import { getDemoClockApi, setDemoClockApi } from '../../../lib/demo-clock-api';
import { isResolverRequest } from '../../../lib/ops-config';
import { readJson, respond } from '../../../lib/respond';
import { devWallets } from '../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  return respond('api/demo-clock', getDemoClockApi);
}

export async function POST(req: Request): Promise<Response> {
  // Switching the shared clock needs the operator token on a real escrow (anyone could move it on a public
  // link otherwise); local development on the in-memory escrow keeps the widget open.
  if (!devWallets() && !isResolverRequest(req)) {
    return Response.json({ error: 'Enter the operator token to change the demo clock.', needsToken: true }, { status: 401 });
  }
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/demo-clock', () => setDemoClockApi(body.json));
}
