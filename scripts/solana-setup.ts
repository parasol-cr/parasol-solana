// Solana devnet setup for the Parasol demo (D35). Idempotent; test network only (D18).
//
//   node scripts/solana-setup.ts [--program <PROGRAM_ID>] [--arbiter <ADDR>] [--platform <ADDR>]
//                                [--demo <ADDR,ADDR,...>] [--write-env]
//
// --arbiter, --platform and --demo take wallet addresses the team created in Phantom, so nobody imports a key into
// a wallet. They are remembered in ~/.parasol-solana/config.json. Without them the generated keys are used.
//
// 1. Keeps every key in ~/.parasol-solana (outside the repo, never committed): admin, resolver, arbiter,
//    platform, and three demo wallets (buyer, backer-1, backer-2).
// 2. Checks the admin's devnet SOL (it pays every fee) and asks the faucet for 1 SOL when it is low.
// 3. Creates Parasol's test USDC mint, with the admin as mint authority, so "Get test funds" works in one click.
// 4. Mints 1,000 test USDC to each demo wallet.
// 5. Writes ~/.parasol-solana/parasol.env (all variables, secrets included) and phantom-import.txt (base58 keys to
//    import the arbiter and demo wallets into Phantom). With --write-env it also writes apps/web/.env.local
//    (git-ignored). Secrets are never printed to the terminal.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (e) {
      if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw e;
    }
  },
});

const { existsSync, mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
const { homedir } = await import('node:os');
const { dirname, join } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const { randomBytes } = await import('node:crypto');
const { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } = await import('@solana/web3.js');
const spl = await import('@solana/spl-token');
const bs58 = (await import('bs58')).default;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(homedir(), '.parasol-solana');
// demo-*: server-held counterparties of the interactive demo in the test view (D36); they hold test USDC only.
const ROLES = ['admin', 'resolver', 'arbiter', 'platform', 'buyer', 'backer-1', 'backer-2', 'demo-arbiter', 'demo-buyer', 'demo-backer-1', 'demo-backer-2'] as const;
const USDC = 1_000_000n;

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const rpcUrl = process.env.SOLANA_RPC_URL || clusterApiUrl('devnet');
if (/mainnet/i.test(rpcUrl)) throw new Error('Devnet only (D18).');
const conn = new Connection(rpcUrl, 'confirmed');
mkdirSync(DIR, { recursive: true });

type Kp = InstanceType<typeof Keypair>;
function loadOrCreate(role: string): Kp {
  const p = join(DIR, `${role}.json`);
  if (existsSync(p)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, 'utf8')) as number[]));
  const kp = Keypair.generate();
  writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

const keys = Object.fromEntries(ROLES.map((r) => [r, loadOrCreate(r)])) as Record<(typeof ROLES)[number], Kp>;
for (const r of ROLES) console.log(`${r.padEnd(9)} ${keys[r].publicKey.toBase58()}`);

const admin = keys.admin;
let sol = await conn.getBalance(admin.publicKey);
console.log(`admin SOL: ${sol / LAMPORTS_PER_SOL}`);
if (sol < 0.5 * LAMPORTS_PER_SOL) {
  try {
    const sig = await conn.requestAirdrop(admin.publicKey, LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, 'confirmed');
    sol = await conn.getBalance(admin.publicKey);
    console.log(`airdropped; admin SOL: ${sol / LAMPORTS_PER_SOL}`);
  } catch {
    console.log(`The devnet faucet refused. Send devnet SOL to ${admin.publicKey.toBase58()} at https://faucet.solana.com and run this again.`);
    process.exit(1);
  }
}

const cfgPath = join(DIR, 'config.json');
const cfg = (existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {}) as {
  mint?: string;
  programId?: string;
  sessionSecret?: string;
  resolverToken?: string;
  arbiter?: string;
  platform?: string;
  demo?: string[];
};
if (!cfg.mint) {
  const mint = await spl.createMint(conn, admin, admin.publicKey, null, 6);
  cfg.mint = mint.toBase58();
  console.log(`created test USDC mint ${cfg.mint}`);
}
const mint = new PublicKey(cfg.mint);
cfg.programId = flag('--program') ?? cfg.programId;
const asAddress = (a: string) => new PublicKey(a.trim()).toBase58(); // throws on a malformed address
cfg.arbiter = flag('--arbiter') ? asAddress(flag('--arbiter')!) : cfg.arbiter;
cfg.platform = flag('--platform') ? asAddress(flag('--platform')!) : cfg.platform;
cfg.demo = flag('--demo') ? flag('--demo')!.split(',').filter(Boolean).map(asAddress) : cfg.demo;
const arbiter = cfg.arbiter ?? keys.arbiter.publicKey.toBase58();
const platform = cfg.platform ?? keys.platform.publicKey.toBase58();
const demo: [string, string][] = cfg.demo?.length
  ? cfg.demo.map((a, i) => [`demo-${i + 1}`, a])
  : (['buyer', 'backer-1', 'backer-2'] as const).map((r) => [r, keys[r].publicKey.toBase58()]);
cfg.sessionSecret ??= randomBytes(32).toString('hex');
cfg.resolverToken ??= randomBytes(24).toString('hex');
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

for (const [name, address] of demo) {
  const ata = await spl.getOrCreateAssociatedTokenAccount(conn, admin, mint, new PublicKey(address));
  if (ata.amount < 500n * USDC) await spl.mintTo(conn, admin, mint, ata.address, admin, 1_000n * USDC);
  console.log(`${name.padEnd(9)} ${address} test USDC: ${(await spl.getAccount(conn, ata.address)).amount / USDC}`);
}
console.log(`arbiter   ${arbiter}
platform  ${platform}`);

const env = [
  '# Parasol on Solana devnet (D35). Generated by scripts/solana-setup.ts. Contains secrets: never commit.',
  'ESCROW_ADAPTER=solana',
  'NEXT_PUBLIC_CHAIN=solana',
  'SOLANA_CLUSTER=devnet',
  `SOLANA_RPC_URL=${rpcUrl}`,
  `SOLANA_PROGRAM_ID=${cfg.programId ?? ''}`,
  `SOLANA_USDC_MINT=${cfg.mint}`,
  `SOLANA_ADMIN_SECRET=${bs58.encode(admin.secretKey)}`,
  `SOLANA_RESOLVER_SECRET=${bs58.encode(keys.resolver.secretKey)}`,
  `ARBITER_ADDRESS=${arbiter}`,
  `PLATFORM_ADDRESS=${platform}`,
  `RESOLVER_ADDRESS=${keys.resolver.publicKey.toBase58()}`,
  `SESSION_SECRET=${cfg.sessionSecret}`,
  `RESOLVER_TOKEN=${cfg.resolverToken}`,
  // Local database of the Solana build, outside the repo (and outside synced folders, which lock PGlite files).
  `PGLITE_DATA_DIR=${join(DIR, 'pglite').split('\\').join('/')}`,
  '# Interactive demo in the test view (D36): demo counterparties and demo arbiter, demo requests only.',
  'DEMO_MODE=1',
  `DEMO_ARBITER_SECRET=${bs58.encode(keys['demo-arbiter'].secretKey)}`,
  `DEMO_BUYER_SECRET=${bs58.encode(keys['demo-buyer'].secretKey)}`,
  `DEMO_BACKER_SECRETS=${bs58.encode(keys['demo-backer-1'].secretKey)},${bs58.encode(keys['demo-backer-2'].secretKey)}`,
  '',
].join('\n');
writeFileSync(join(DIR, 'parasol.env'), env, { mode: 0o600 });
writeFileSync(
  join(DIR, 'phantom-import.txt'),
  ['# Import into Phantom: Add account > Import private key. Devnet test keys only.', ...(['arbiter', 'buyer', 'backer-1', 'backer-2'] as const).map((r) => `${r}: ${bs58.encode(keys[r].secretKey)}`), ''].join('\n'),
  { mode: 0o600 },
);
if (args.includes('--write-env')) {
  const target = join(ROOT, 'apps/web/.env.local');
  // Never overwrite an earlier backup: each run keeps the file it replaces under its own timestamp.
  const backup = existsSync(target) ? `${target}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}` : undefined;
  if (backup) writeFileSync(backup, readFileSync(target), { mode: 0o600 });
  writeFileSync(target, env, { mode: 0o600 });
  console.log(`wrote ${target}${backup ? ` (previous file kept as ${backup})` : ''}`);
}
console.log(`\nwrote ${join(DIR, 'parasol.env')} and ${join(DIR, 'phantom-import.txt')}`);
if (!cfg.programId) console.log('No program id yet: deploy solana/ and run again with --program <PROGRAM_ID>.');
