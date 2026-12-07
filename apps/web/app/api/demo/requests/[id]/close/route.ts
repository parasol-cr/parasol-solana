// POST /api/demo/requests/:id/close: closes a demo auction now and runs the same clearing (D36). Test view only.
import { parseId } from '../../../../../../lib/auction-api';
import { demoClose, demoGuard } from '../../../../../../lib/demo';
import { getDb } from '../../../../../../lib/db';
import { getEscrow } from '../../../../../../lib/escrow';
import { respond } from '../../../../../../lib/respond';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return respond('api/demo/close', async () => {
    const denied = demoGuard(req);
    if (denied) return denied;
    const id = parseId((await ctx.params).id);
    if (id === undefined) return { status: 404, body: { error: 'Demo request not found.' } };
    return demoClose(await getDb(), getEscrow(), id, Math.floor(Date.now() / 1000));
  });
}
