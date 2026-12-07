// POST /api/demo/requests/:id/backers: demo backers bid on a demo request whose deposit is funded (D36). Test view only.
import { parseId } from '../../../../../../lib/auction-api';
import { demoBackersBid, demoGuard } from '../../../../../../lib/demo';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { respond } from '../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond('api/demo/backers', async () => {
    const denied = demoGuard(req);
    if (denied) return denied;
    const id = parseId((await ctx.params).id);
    if (id === undefined) return { status: 404, body: { error: 'Demo request not found.' } };
    return demoBackersBid(await getDb(), getEscrow(), id, Math.floor(Date.now() / 1000));
  });
}
