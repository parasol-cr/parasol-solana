// Palisades replay on the test network (D29): demo clock On, full M1 flow with Trustless Work.
// Plays the buyer and two backers with test keys; the arbiter signs at /ops/arbiter in Varial.
// Requires the app running with ESCROW_ADAPTER=trustless-work, DEMO_CLOCK_ENABLED=1 and RESOLVER_TOKEN.
// Run: node scripts/e2e/palisades-replay.ts <phase>   phases: setup | clear | outcome | settle | off
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { walletCookie } from './wallet-login.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const readEnv = (p: string) => {
  const out: Record<string, string> = {};
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
};
const env = { ...readEnv(join(ROOT, '.env.local')), ...readEnv(join(ROOT, 'apps/web/.env.local')) };
if (env.STELLAR_NETWORK !== 'testnet') throw new Error('refusing: not testnet');
const BASE = process.env.PARASOL_BASE_URL ?? 'http://localhost:3000';
const STATE = join(ROOT, 'scripts/e2e/palisades-replay.state.json');
const state: Record<string, any> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
const U = 1_000_000n;
const t = (iso: string) => Math.floor(Date.parse(iso) / 1000);

async function call(method: string, path: string, body?: unknown, auth = false, cookie?: string): Promise<any> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${env.RESOLVER_TOKEN}` } : {}), ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}
const sign = (tx: { xdr: string }, secret: string) => {
  const x = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET);
  x.sign(Keypair.fromSecret(env[secret]!));
  return x.toXDR();
};
const clock = (iso: string) => call('POST', '/api/demo-clock', { enabled: true, at: t(iso) }, true);
const show = (label: string, v: unknown) => console.log(label, JSON.stringify(v).slice(0, 1200));

const phase = process.argv[2];
if (phase === 'setup') {
  show('clock', await clock('2024-06-01T00:00:00Z'));
  const created = await call('POST', '/api/requests', {
    buyer: env.BUYER_TEST_ADDRESS, templateId: 'wildfire.perimeter', lat: '34.045', lon: '-118.535', // synthetic point inside the final perimeter
    limit: (100n * U).toString(), maxRateBps: 1000,
    auctionEnd: t('2024-06-10T00:00:00Z'), termStart: t('2024-07-01T00:00:00Z'), termEnd: t('2025-06-30T00:00:00Z'),
    exposure: { kind: 'home', declaredValue: (500n * U).toString() }, exposed: true,
  }, false, await walletCookie(BASE, env.BUYER_TEST_SECRET!));
  state.id = created.request?.id ?? created.id;
  save();
  console.log('request', state.id);
  const dep = await call('POST', `/api/requests/${state.id}/deposit`, { from: env.BUYER_TEST_ADDRESS });
  show('deposit', await call('POST', `/api/requests/${state.id}/deposit/confirm`, { tx: dep.tx, signedXdr: sign(dep.tx, 'BUYER_TEST_SECRET') }));
  for (const [who, cap, rate] of [['BACKER1_TEST', 60n, 300], ['BACKER2_TEST', 60n, 400]] as const) {
    const placed = await call('POST', `/api/requests/${state.id}/bids`, { backer: env[`${who}_ADDRESS`], capacity: (cap * U).toString(), rateBps: rate }, false, await walletCookie(BASE, env[`${who}_SECRET`]!));
    show(`bid ${who}`, await call('POST', `/api/requests/${state.id}/bids/${placed.bid.id}/confirm`, { tx: placed.tx, signedXdr: sign(placed.tx, `${who}_SECRET`) }));
  }
} else if (phase === 'clear') {
  show('clock', await clock('2024-06-10T00:05:00Z'));
  show('clear', await call('POST', `/api/requests/${state.id}/clear`));
} else if (phase === 'outcome') {
  show('clock', await clock('2025-01-20T00:00:00Z'));
  show('outcome', await call('POST', '/api/ops/outcomes', { requestId: state.id }, true));
} else if (phase === 'settle') {
  // Past the dispute window on the demo clock.
  show('clock', await clock('2025-01-20T01:00:00Z'));
  show('settle', await call('POST', '/api/ops/settlements', { requestId: state.id }, true));
  show('arbiter actions', await call('GET', '/api/arbiter/actions'));
} else if (phase === 'off') {
  show('clock', await call('POST', '/api/demo-clock', { enabled: false }, true));
} else {
  console.error('usage: node scripts/e2e/palisades-replay.ts <setup|clear|outcome|settle|off>');
  process.exit(2);
}
