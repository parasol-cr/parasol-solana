// POST /api/demo/backer: the backer route of the demo (D36). The demo buyer lists and funds a fresh request for the
// signed-in visitor to back; demo backers bid too. Test view only.
import { demoBackerScenario, demoGuard } from '../../../../lib/demo';
import { getDb } from '../../../../lib/db';
import { getEscrow } from '../../../../lib/escrow';
import { respond } from '../../../../lib/respond';
import { sessionAddress } from '../../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  return respond('api/demo/backer', async () => {
    const denied = demoGuard(req);
    if (denied) return denied;
    const visitor = sessionAddress(req);
    if (!visitor) return { status: 401, body: { error: 'Connect your wallet first.' } };
    return demoBackerScenario(await getDb(), getEscrow(), visitor, Math.floor(Date.now() / 1000));
  });
}
