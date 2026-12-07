// End-to-end check of the interactive demo (D36) against a running app on Solana devnet, as a judge would use it:
// a brand-new wallet with no SOL signs in, switches to the test view, gets test USDC, then plays both routes.
//
//   node scripts/demo-e2e.ts [http://localhost:3000]
//
// Buyer route: list a demo request, fund the deposit, demo backers bid, close, storm → the judge receives the limit.
// Backer route: the demo buyer lists a farm request, the judge bids, close, calm season → the judge gets capital + price.
// It also checks that the commercial view never sees a demo request.
const { Keypair, Transaction, Connection, PublicKey, clusterApiUrl } = await import('@solana/web3.js');
const { getAssociatedTokenAddressSync, getAccount } = await import('@solana/spl-token');
const { createPrivateKey, sign } = await import('node:crypto');

const BASE = process.argv[2] ?? 'http://localhost:3000';
const USDC = 1_000_000n;
const judge = Keypair.generate();
const address = judge.publicKey.toBase58();
let cookie = 'parasol_view=test';

type Json = Record<string, any>;
async function call(method: string, path: string, body?: unknown, view: 'test' | 'commercial' = 'test'): Promise<{ status: number; json: Json }> {
  const jar = view === 'test' ? cookie : cookie.replace('parasol_view=test', 'parasol_view=commercial');
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: jar },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = `${cookie}; ${set.split(';')[0]}`;
  const text = await res.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}
async function ok(method: string, path: string, body?: unknown): Promise<Json> {
  const r = await call(method, path, body);
  if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status}: ${JSON.stringify(r.json)}`);
  return r.json;
}
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
function signMessage(message: string): string {
  const key = createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(judge.secretKey.subarray(0, 32))]), format: 'der', type: 'pkcs8' });
  return sign(null, Buffer.from(message, 'utf8'), key).toString('base64');
}
function walletSign(xdr: string): string {
  const tx = Transaction.from(Buffer.from(xdr, 'base64'));
  tx.partialSign(judge);
  return tx.serialize().toString('base64');
}

const conn = new Connection(process.env.SOLANA_RPC_URL || clusterApiUrl('devnet'), 'confirmed');
async function usdc(): Promise<bigint> {
  const mint = new PublicKey(process.env.SOLANA_USDC_MINT!);
  try {
    return (await getAccount(conn, getAssociatedTokenAddressSync(mint, judge.publicKey))).amount;
  } catch {
    return 0n;
  }
}
const step = (s: string) => console.log(`\n▶ ${s}`);
const fmt = (b: bigint) => `${b / USDC}.${(b % USDC).toString().padStart(6, '0')}`;

step(`judge wallet ${address} (no SOL)`);
const { token, message } = await ok('POST', '/api/session/challenge', { address });
await ok('POST', '/api/session', { token, signature: signMessage(message) });
console.log('signed in');
const demo = await ok('GET', '/api/demo');
console.log('demo participants (automated):', demo.participants);
const funds = await ok('POST', '/api/wallet/test-funds');
console.log('test funds tx', funds.hash, '→ USDC', funds.balances.usdc, 'SOL', funds.balances.xlm);

// ---------- buyer route ----------
step('BUYER ROUTE: list a demo request');
const now = Math.floor(Date.now() / 1000);
const auctionEnd = now + 2 * 86_400;
const created = await ok('POST', '/api/requests', {
  buyer: address,
  templateId: 'rain.rolling_max',
  lat: '9.660000',
  lon: '-84.020000',
  limit: (100n * USDC).toString(),
  maxRateBps: 800,
  termStart: auctionEnd,
  termEnd: auctionEnd + 90 * 86_400,
  auctionEnd,
  exposure: { kind: 'farm', declaredValue: (5_000n * USDC).toString() },
  exposed: true,
  threshold: 4000,
  params: { windowHours: 72 },
  demo: true,
});
const buyId = created.request.id as string;
console.log('request', buyId, 'demo =', created.request.demo);
const commercial = await call('GET', `/api/requests/${buyId}`, undefined, 'commercial');
console.log('commercial view sees it?', commercial.status === 404 ? 'no (404) ✓' : `YES (${commercial.status}) ✗`);
if (commercial.status !== 404) throw new Error('a demo request leaked into the commercial view');

step('fund the deposit from the judge wallet');
const dep = await ok('POST', `/api/requests/${buyId}/deposit`, { from: address });
const depDone = await ok('POST', `/api/requests/${buyId}/deposit/confirm`, { tx: dep.tx, signedXdr: walletSign(dep.tx.xdr) });
console.log('deposit tx', depDone.txHash);

step('demo backers bid');
const bots = await ok('POST', `/api/demo/requests/${buyId}/backers`);
for (const b of bots.bids) console.log(`  ${b.backer.slice(0, 6)}… ${fmt(BigInt(b.capacity))} USDC at ${b.rateBps / 100}% → tx ${b.txHash}`);

step('close the auction');
const closed = await ok('POST', `/api/demo/requests/${buyId}/close`);
console.log('clearing', closed.clearing?.result?.status, 'rate', closed.clearing?.result?.clearingRateBps, 'bps; deposit split', JSON.stringify(closed.demoArbiter));
const beforeStorm = await usdc();

step('simulate: storm');
const storm = await ok('POST', `/api/demo/requests/${buyId}/weather`, { scenario: 'storm' });
console.log('settlement', JSON.stringify(storm.settlement.shares.map((s: Json) => s.result)), 'arbiter', JSON.stringify(storm.demoArbiter));
const afterStorm = await usdc();
console.log(`judge USDC ${fmt(beforeStorm)} → ${fmt(afterStorm)} (+${fmt(afterStorm - beforeStorm)})`);
if (afterStorm - beforeStorm !== 100n * USDC) throw new Error('the buyer did not receive the 100 USDC limit');

// ---------- backer route ----------
step('BACKER ROUTE: the demo buyer lists a farm request');
const scen = await ok('POST', '/api/demo/backer');
const backId = scen.requestId as string;
console.log('request', backId, 'deposit tx', scen.depositTx);
for (const b of scen.bids) console.log(`  demo backer ${b.backer.slice(0, 6)}… ${fmt(BigInt(b.capacity))} USDC at ${b.rateBps / 100}%`);
const beforeBid = await usdc();

step('the judge bids 50 USDC at 5.00 %');
const bid = await ok('POST', `/api/requests/${backId}/bids`, { backer: address, capacity: (50n * USDC).toString(), rateBps: 500 });
const bidDone = await ok('POST', `/api/requests/${backId}/bids/${bid.bid.id}/confirm`, { tx: bid.tx, signedXdr: walletSign(bid.tx.xdr) });
console.log('bid tx', bidDone.txHash);

step('close the auction');
const closed2 = await ok('POST', `/api/demo/requests/${backId}/close`);
const shares = closed2.clearing?.result?.shares ?? [];
console.log('clearing rate', closed2.clearing?.result?.clearingRateBps, 'bps; shares', JSON.stringify(shares));

step('simulate: calm season');
const calm = await ok('POST', `/api/demo/requests/${backId}/weather`, { scenario: 'calm' });
console.log('settlement', JSON.stringify(calm.settlement.shares.map((s: Json) => `${s.backer.slice(0, 6)}… ${s.result} ${s.txHash ?? ''}`)));
console.log('arbiter', JSON.stringify(calm.demoArbiter));
const afterCalm = await usdc();
console.log(`judge USDC ${fmt(beforeBid)} → ${fmt(afterCalm)} (${afterCalm >= beforeBid ? '+' : '-'}${fmt(afterCalm >= beforeBid ? afterCalm - beforeBid : beforeBid - afterCalm)})`);
if (afterCalm <= beforeBid) throw new Error('the backer did not earn the price');
console.log('\n✓ both demo routes work end to end on devnet');
