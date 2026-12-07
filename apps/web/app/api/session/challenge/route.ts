// Wallet login, step 1: a short-lived message for the wallet to sign (lib/wallet-session.ts).
import { readJson } from '../../../../lib/respond';
import { createChallenge, isAddress } from '../../../../lib/wallet-session';
import { addressRule } from '../../../../lib/chain';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  const body = await readJson(req);
  if ('error' in body) return body.error;
  const address = (body.json as { address?: unknown } | null)?.address;
  if (!isAddress(address)) return Response.json({ error: addressRule() }, { status: 400 });
  return Response.json(createChallenge(address, Math.floor(Date.now() / 1000)));
}
