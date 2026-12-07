// Wallet onboarding (E10-S5). POST {}: fund the signed-in account with Friendbot if needed and return the unsigned
// trustline + swap transaction. PUT { signedXdr }: submit it after the wallet signs. Test network only; no keys here.
// On Solana (D35) POST mints test USDC straight to the signed-in wallet and returns { hash, balances }.
import { isSolana } from '../../../../lib/chain';
import { readJson } from '../../../../lib/respond';
import { solanaTestFunds } from '../../../../lib/solana-faucet';
import { prepareTestFunds, submitTestFunds } from '../../../../lib/wallet-onboarding';
import { sessionAddress } from '../../../../lib/wallet-session';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const signedOut = () => Response.json({ error: 'Connect your wallet first.' }, { status: 401 });
const failed = (e: unknown) => Response.json({ error: (e as Error).message }, { status: 400 });

export async function POST(req: Request): Promise<Response> {
  const address = sessionAddress(req);
  if (!address) return signedOut();
  try {
    if (isSolana()) return Response.json(await solanaTestFunds(address));
    return Response.json(await prepareTestFunds(address));
  } catch (e) {
    return failed(e);
  }
}

export async function PUT(req: Request): Promise<Response> {
  const address = sessionAddress(req);
  if (!address) return signedOut();
  const body = await readJson(req);
  if ('error' in body) return body.error;
  const signedXdr = (body.json as { signedXdr?: unknown } | null)?.signedXdr;
  if (typeof signedXdr !== 'string') return Response.json({ error: 'Send the signed transaction.' }, { status: 400 });
  try {
    return Response.json(await submitTestFunds(address, signedXdr));
  } catch (e) {
    return failed(e);
  }
}
