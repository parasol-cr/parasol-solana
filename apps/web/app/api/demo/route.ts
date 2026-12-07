// GET /api/demo: whether the interactive demo (D36) is on, and its automated participants. Test view only.
import { demoGuard } from '../../../lib/demo';
import { demoParticipants } from '../../../lib/demo-config';
import { respond } from '../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  return respond('api/demo', async () => demoGuard(req) ?? { status: 200, body: { available: true, participants: demoParticipants() } });
}
