// Seeds a local dev server (ESCROW_ADAPTER=memory, the default) with requests in each state, for the
// accessibility pass (E7-T1): one open wildfire request with bids, one open rain request, one cleared quake
// request with a protection. Random throwaway keys; the memory escrow accepts its own fake signatures.
// Run: node scripts/e2e/a11y-seed.ts [baseUrl]   (never against the test network deployment)
import { Keypair } from '@stellar/stellar-sdk';
import { walletCookie } from './wallet-login.ts';

const BASE = process.argv[2] ?? 'http://localhost:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('refusing: local dev servers only');
const U = 1_000_000n;
const signed = (tx: { xdr: string; signer: string }) => `signed-by:${tx.signer}|${tx.xdr}`;

async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<any> {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

const buyer = Keypair.random();
const backers = [Keypair.random(), Keypair.random()];
const buyerCookie = await walletCookie(BASE, buyer.secret());
const now = Math.floor(Date.now() / 1000);

async function request(body: Record<string, unknown>): Promise<string> {
  const created = await call('POST', '/api/requests', { buyer: buyer.publicKey(), exposed: true, ...body }, buyerCookie);
  const id: string = created.request?.id ?? created.id;
  const dep = await call('POST', `/api/requests/${id}/deposit`, { from: buyer.publicKey() });
  await call('POST', `/api/requests/${id}/deposit/confirm`, { tx: dep.tx, signedXdr: signed(dep.tx) });
  return id;
}

async function bid(id: string, who: Keypair, capacity: bigint, rateBps: number) {
  const cookie = await walletCookie(BASE, who.secret());
  const placed = await call('POST', `/api/requests/${id}/bids`, { backer: who.publicKey(), capacity: (capacity * U).toString(), rateBps }, cookie);
  await call('POST', `/api/requests/${id}/bids/${placed.bid.id}/confirm`, { tx: placed.tx, signedXdr: signed(placed.tx) });
}

const year = 365 * 86_400;
// Cleared quake request (Nicoya): short auction, then clear.
const quakeEnd = now + 25;
const quake = await request({
  templateId: 'quake.magnitude_radius', lat: '10.15', lon: '-85.45', threshold: 70, params: { radiusKm: 50 },
  limit: (100n * U).toString(), maxRateBps: 1000, auctionEnd: quakeEnd, termStart: quakeEnd + 86_400, termEnd: quakeEnd + 86_400 + year,
  exposure: { kind: 'business', declaredValue: (500n * U).toString() },
});
await bid(quake, backers[0]!, 60n, 300);
await bid(quake, backers[1]!, 60n, 450);

// Open wildfire request (Palisades) with bids.
const fireEnd = now + 7 * 86_400;
const fire = await request({
  templateId: 'wildfire.perimeter', lat: '34.0459', lon: '-118.5265',
  limit: (100n * U).toString(), maxRateBps: 1000, auctionEnd: fireEnd, termStart: fireEnd + 14 * 86_400, termEnd: fireEnd + 14 * 86_400 + year,
  exposure: { kind: 'home', declaredValue: (500n * U).toString() },
});
await bid(fire, backers[0]!, 40n, 350);
await bid(fire, backers[1]!, 30n, 600);

// Open rain request (Tarrazú) with no bids.
const rainEnd = now + 5 * 86_400;
const rain = await request({
  templateId: 'rain.rolling_max', lat: '9.65', lon: '-84.02', threshold: 1500, params: { windowHours: 72 },
  limit: (50n * U).toString(), maxRateBps: 1200, auctionEnd: rainEnd, termStart: rainEnd + 86_400, termEnd: rainEnd + 86_400 + year,
  exposure: { kind: 'farm', declaredValue: (200n * U).toString() },
});

await new Promise((r) => setTimeout(r, Math.max(0, quakeEnd - Math.floor(Date.now() / 1000) + 3) * 1000));
await call('POST', `/api/requests/${quake}/clear`);
console.log(JSON.stringify({ buyer: buyer.publicKey(), cleared: quake, openWildfire: fire, openRain: rain }));
