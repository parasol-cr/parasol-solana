// Protection requests (E1-S1). Logic lives in lib/requests-api.ts so tests can run it on PGlite.
import { getDb } from '../../../lib/db';
import { createRequestApi, listOpenRequestsApi } from '../../../lib/requests-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: 'The request body must be JSON.' }, { status: 400 });
  }
  const { status, body } = await createRequestApi(await getDb(), json, Math.floor(Date.now() / 1000));
  return Response.json(body, { status });
}

export async function GET(): Promise<Response> {
  const { status, body } = await listOpenRequestsApi(await getDb());
  return Response.json(body, { status });
}
