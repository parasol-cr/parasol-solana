// Spike E0-S1 helper: creates the test-network keys Parasol's server side needs (D22 five-key mapping)
// plus test buyer/backer wallets, funds them with Friendbot, adds the USDC trustline and swaps some
// test XLM for test USDC on the testnet DEX. TEST NETWORK ONLY (D18).
// Secrets are written only to .env.local (git-ignored); the console shows public addresses only.
// Run: node scripts/spikes/testnet-keys.ts   (idempotent: reuses keys already in .env.local)
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ENV_PATH = join(ROOT, '.env.local');

function readEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

const env = readEnv();
if (env.STELLAR_NETWORK !== 'testnet') throw new Error('refusing to run: STELLAR_NETWORK must be testnet');
const horizon = new Horizon.Server(env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org');
const USDC = new Asset('USDC', env.USDC_ISSUER ?? 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

// Server-held Parasol keys (D22) and test wallets that stand in for real users during the spike.
const ROLES: { name: string; swapXlm: number }[] = [
  { name: 'ADMIN', swapXlm: 0 },
  { name: 'RESOLVER', swapXlm: 0 },
  { name: 'BUYER_TEST', swapXlm: 300 },
  { name: 'BACKER1_TEST', swapXlm: 300 },
  { name: 'BACKER2_TEST', swapXlm: 300 },
];

async function exists(address: string): Promise<boolean> {
  try { await horizon.loadAccount(address); return true; } catch { return false; }
}

async function submit(kp: Keypair, ops: ReturnType<typeof Operation.changeTrust>[]): Promise<string> {
  const account = await horizon.loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  for (const op of ops) tx.addOperation(op);
  const built = tx.setTimeout(60).build();
  built.sign(kp);
  const res = await horizon.submitTransaction(built);
  return res.hash;
}

for (const role of ROLES) {
  const secretKey = `${role.name}_SECRET`;
  let kp: Keypair;
  if (env[secretKey]) {
    kp = Keypair.fromSecret(env[secretKey]!);
  } else {
    kp = Keypair.random();
    appendFileSync(ENV_PATH, `\n${role.name}_ADDRESS=${kp.publicKey()}\n${secretKey}=${kp.secret()}\n`);
  }
  const address = kp.publicKey();

  if (!(await exists(address))) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
    if (!r.ok) throw new Error(`friendbot failed for ${role.name}: HTTP ${r.status}`);
  }
  const account = await horizon.loadAccount(address);
  const hasUsdc = account.balances.some((b) => 'asset_code' in b && b.asset_code === 'USDC' && b.asset_issuer === USDC.getIssuer());
  if (!hasUsdc) await submit(kp, [Operation.changeTrust({ asset: USDC })]);

  const usdc = () => horizon.loadAccount(address).then((a) => a.balances.find((b) => 'asset_code' in b && b.asset_code === 'USDC')?.balance ?? '0');
  if (role.swapXlm > 0 && Number(await usdc()) < 50) {
    await submit(kp, [Operation.pathPaymentStrictSend({
      sendAsset: Asset.native(), sendAmount: String(role.swapXlm),
      destination: address, destAsset: USDC, destMin: '1',
    }) as unknown as ReturnType<typeof Operation.changeTrust>]);
  }
  console.log(`${role.name.padEnd(13)} ${address}  USDC ${await usdc()}`);
}
