// Wallet login (lib/wallet-session.ts). GET: who is signed in. POST: exchange a signed challenge for a session
// cookie (or, with the in-memory escrow only, act as any address). DELETE: sign out.
import { addressHint, CHAIN } from '../../../lib/chain';
import { readJson } from '../../../lib/respond';
import {
  clearedSessionCookie,
  devWallets,
  isAddress,
  sessionAddress,
  sessionCookie,
  sessionToken,
  verifyChallenge,
} from '../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const nowSeconds = () => Math.floor(Date.now() / 1000);

export async function GET(req: Request): Promise<Response> {
  return Response.json({ address: sessionAddress(req) ?? null, devWallets: devWallets(), chain: CHAIN });
}

export async function POST(req: Request): Promise<Response> {
  const body = await readJson(req);
  if ('error' in body) return body.error;
  const b = (body.json ?? {}) as { token?: unknown; signature?: unknown; devAddress?: unknown };
  let address: string;
  if (b.devAddress !== undefined) {
    if (!devWallets()) return Response.json({ error: 'Simulated wallets only work with the in-memory escrow.' }, { status: 403 });
    if (!isAddress(b.devAddress)) return Response.json({ error: addressHint() }, { status: 400 });
    address = b.devAddress;
  } else {
    if (typeof b.token !== 'string' || typeof b.signature !== 'string') {
      return Response.json({ error: 'Send the sign-in token and the wallet signature.' }, { status: 400 });
    }
    try {
      address = verifyChallenge(b.token, b.signature, nowSeconds());
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 401 });
    }
  }
  return Response.json({ address }, { headers: { 'set-cookie': sessionCookie(sessionToken(address, nowSeconds())) } });
}

export async function DELETE(): Promise<Response> {
  return Response.json({ address: null }, { headers: { 'set-cookie': clearedSessionCookie() } });
}
