// The test-network demo clock (D29, pending approval). Logic in lib/demo-clock-api.ts.
import { getDemoClockApi, setDemoClockApi } from '../../../lib/demo-clock-api';
import { readJson, respond } from '../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  return respond('api/demo-clock', getDemoClockApi);
}

export async function POST(req: Request): Promise<Response> {
  const body = await readJson(req);
  if ('error' in body) return body.error;
  return respond('api/demo-clock', () => setDemoClockApi(body.json));
}
