// Copies the app's test-network configuration from the local .env.local files into the linked Vercel
// project's Production environment. Prints variable names only, never values. TEST NETWORK ONLY (D18).
// Requires: `npx.cmd vercel@latest login` and `vercel link` (the .vercel/ folder) at the repo root.
// Run from the repo root: node scripts/deploy/push-vercel-env.mjs
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const readEnv = (p) => {
  const out = {};
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
};
const local = { ...readEnv('.env.local'), ...readEnv('apps/web/.env.local') };
if (local.STELLAR_NETWORK !== 'testnet') throw new Error('refusing: STELLAR_NETWORK is not testnet');

// Server-side configuration the deployed app needs. Test buyer/backer secrets stay local (scripts only).
const copy = [
  'TW_API_KEY', 'TW_BASE_URL', 'STELLAR_NETWORK', 'STELLAR_HORIZON_URL', 'STELLAR_SOROBAN_RPC_URL',
  'USDC_ISSUER', 'PLATFORM_ADDRESS', 'ARBITER_ADDRESS', 'ADMIN_ADDRESS', 'ADMIN_SECRET',
  'RESOLVER_ADDRESS', 'RESOLVER_SECRET', 'RESOLVER_TOKEN',
];
const vars = Object.fromEntries(copy.map((k) => [k, local[k]]));
Object.assign(vars, {
  ESCROW_ADAPTER: 'trustless-work', // without it the public app would run on simulated wallets
  DISPUTE_WINDOW_SECONDS: '120',
  DEMO_CLOCK_ENABLED: '1',
  SESSION_SECRET: randomBytes(32).toString('hex'), // fresh, only for the deployment
});
const missing = Object.entries(vars).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) throw new Error(`missing in .env.local: ${missing.join(', ')}`);

const vercel = (args, input) =>
  spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'vercel@latest', ...args], {
    input, encoding: 'utf8', shell: process.platform === 'win32',
  });

for (const [name, value] of Object.entries(vars)) {
  vercel(['env', 'rm', name, 'production', '--yes']); // replace if it exists; ignore "not found"
  const r = vercel(['env', 'add', name, 'production'], value);
  console.log(`${r.status === 0 ? 'ok    ' : 'FAILED'} ${name}`);
  if (r.status !== 0) console.log((r.stderr || '').split('\n').filter((l) => l && !l.includes('npm WARN')).slice(-3).join('\n'));
}
console.log('Done. Values were not printed. Redeploy Production to apply them.');
