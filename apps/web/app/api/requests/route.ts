// Protection requests (E1-S1). Logic lives in lib/requests-api.ts so tests can run it on PGlite.
import { getDb } from '../../../lib/db';
import { admitBuyerScenario, demoGuard } from '../../../lib/demo';
import { demoClockState } from '../../../lib/demo-clock';
import { createRequestApi, listOpenRequestsApi, type ApiResult } from '../../../lib/requests-api';
import { listOpenRequestsWithSamples } from '../../../lib/sample-view';
import { viewModeFromRequest } from '../../../lib/view-mode';
import { sessionAddress, walletGate } from '../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Every answer is JSON, including unexpected failures, so the form can always show a message.
async function respond(run: () => Promise<ApiResult>): Promise<Response> {
  try {
    const { status, body } = await run();
    return Response.json(body, { status });
  } catch (e) {
    console.error('[api/requests]', e);
    return Response.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
  }
}

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'The request body must be JSON.' }, { status: 400 });
  }
  // The buyer is the signed-in wallet (wallet login), so nobody can open a request in another account's name.
  const denied = walletGate(req, (json as { buyer?: unknown } | null)?.buyer, 'buyer');
  if (denied) return denied;
  const signedIn = sessionAddress(req);
  if (signedIn && json && typeof json === 'object' && !('buyer' in json)) (json as Record<string, unknown>).buyer = signedIn;
  // Buyer route of the interactive demo (D36): a request sent with `demo: true` from the test view becomes a demo
  // request, so demo backers bid on it and its season can be simulated. Refused anywhere else.
  const wantsDemo = Boolean(json && typeof json === 'object' && (json as Record<string, unknown>).demo === true);
  if (json && typeof json === 'object') delete (json as Record<string, unknown>).demo;
  if (wantsDemo) {
    const denied = demoGuard(req);
    if (denied) return Response.json(denied.body, { status: denied.status });
    return respond(async () => {
      const now = Math.floor(Date.now() / 1000);
      const buyer = String((json as { buyer?: unknown }).buyer ?? '');
      const refused = await admitBuyerScenario(buyer, now);
      if (refused) return { status: 429, body: { error: refused } };
      return createRequestApi(await getDb(), json, now, { demo: true });
    });
  }
  return respond(async () => {
    // While the demo clock is on, the request is checked against demo time and tagged as a replay (D29).
    const clock = await demoClockState();
    return createRequestApi(await getDb(), json, clock.now, { replay: clock.enabled });
  });
}

export async function GET(req?: Request): Promise<Response> {
  return respond(async () => {
    const real = await listOpenRequestsApi(await getDb());
    // The test view adds the sample market (D34); the commercial view lists real requests only.
    return viewModeFromRequest(req) === 'test' ? listOpenRequestsWithSamples(real) : real;
  });
}
