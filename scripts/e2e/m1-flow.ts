// End-to-end check of the M1 flow against the running web app with ESCROW_ADAPTER=trustless-work
// (test network only). Plays the buyer and two backers with the test keys from .env.local and signs
// their transactions locally, the way their wallets would. The arbiter step stays with the person
// holding that key (/ops/arbiter). Run: node scripts/e2e/m1-flow.ts [baseUrl]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { walletCookie } from './wallet-login.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const env: Record<string, string> = {};
for (const line of readFileSync(join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) env[m[1]!] = m[2]!.trim();
}
if (env.STELLAR_NETWORK !== 'testnet') throw new Error('refusing: not testnet');
const BASE = process.argv[2] ?? 'http://localhost:3000';
const U = 1_000_000n;

async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<any> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v)),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

function sign(tx: { xdr: string }, secretName: string): string {
  const t = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET);
  t.sign(Keypair.fromSecret(env[secretName]!));
  return t.toXDR();
}

const now = Math.floor(Date.now() / 1000);
const auctionEnd = now + 6 * 60; // six minutes to fund the deposit and both bids
const termStart = auctionEnd + 14 * 86_400; // wildfire waiting period (D7)
const termEnd = termStart + 365 * 86_400;

console.log('1. buyer creates a wildfire request (limit 100 USDC, max 10 % a year)');
const created = await call('POST', '/api/requests', {
  buyer: env.BUYER_TEST_ADDRESS, templateId: 'wildfire.perimeter', lat: '34.0459', lon: '-118.5265',
  limit: (100n * U).toString(), maxRateBps: 1000, termStart, termEnd, auctionEnd,
  exposure: { kind: 'home', declaredValue: (500n * U).toString() }, exposed: true,
}, await walletCookie(BASE, env.BUYER_TEST_SECRET!));
const id: string = created.request?.id ?? created.id;
console.log(`   request ${id}`);

console.log('2. buyer funds the deposit escrow (D21)');
const dep = await call('POST', `/api/requests/${id}/deposit`, { from: env.BUYER_TEST_ADDRESS });
const depDone = await call('POST', `/api/requests/${id}/deposit/confirm`, { tx: dep.tx, signedXdr: sign(dep.tx, 'BUYER_TEST_SECRET') });
console.log(`   deposit escrow ${dep.deposit?.contractId ?? dep.deposit?.id} tx ${depDone.txHash}`);

const bids: [string, bigint, number][] = [['BACKER1_TEST', 60n, 300], ['BACKER2_TEST', 60n, 400]];
for (const [who, capacity, rate] of bids) {
  console.log(`3. ${who} bids ${capacity} USDC at ${rate} bps and funds its escrow (D19)`);
  const placed = await call('POST', `/api/requests/${id}/bids`, { backer: env[`${who}_ADDRESS`], capacity: (capacity * U).toString(), rateBps: rate }, await walletCookie(BASE, env[`${who}_SECRET`]!));
  const done = await call('POST', `/api/requests/${id}/bids/${placed.bid.id}/confirm`, { tx: placed.tx, signedXdr: sign(placed.tx, `${who}_SECRET`) });
  console.log(`   bid ${placed.bid.id} escrow ${placed.escrow?.contractId ?? placed.escrow?.id} tx ${done.txHash}`);
}

const wait = Math.max(0, auctionEnd - Math.floor(Date.now() / 1000)) + 5;
console.log(`4. waiting ${wait}s for the auction to end…`);
await new Promise((r) => setTimeout(r, wait * 1000));

console.log('5. anyone clears the auction');
const cleared = await call('POST', `/api/requests/${id}/clear`);
console.log(JSON.stringify(cleared, null, 2).slice(0, 2500));
const clearing = await call('GET', `/api/requests/${id}/clearing`);
console.log('   published clearing sha256:', clearing.sha256 ?? clearing.resultSha256 ?? '(see body)');
const actions = await call('GET', '/api/arbiter/actions');
console.log(`6. pending arbiter actions: ${JSON.stringify(actions).slice(0, 800)}`);
console.log(`Open ${BASE}/requests/${id} and ${BASE}/ops/arbiter`);
