// Protection requests (E1-S1). Logic lives in lib/requests-api.ts so tests can run it on PGlite.
import { getDb } from '../../../lib/db';
import { demoClockState } from '../../../lib/demo-clock';
import { createRequestApi, listOpenRequestsApi, type ApiResult } from '../../../lib/requests-api';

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
  return respond(async () => {
    // While the demo clock is on, the request is checked against demo time and tagged as a replay (D29).
    const clock = await demoClockState();
    return createRequestApi(await getDb(), json, clock.now, { replay: clock.enabled });
  });
}

export async function GET(): Promise<Response> {
  return respond(async () => listOpenRequestsApi(await getDb()));
}
