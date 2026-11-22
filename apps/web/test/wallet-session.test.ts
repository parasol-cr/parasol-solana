// Wallet login (lib/wallet-session.ts, /api/session) and who may act as buyer or backer, plus the operator token
// on the demo clock. Signatures are made the way Varial's signMessage makes them (SEP-53).
import type { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { listRequestsByStatus, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as postClock } from '../app/api/demo-clock/route';
import { POST as createRequestRoute } from '../app/api/requests/route';
import { POST as challengeRoute } from '../app/api/session/challenge/route';
import { DELETE as signOut, GET as whoAmI, POST as signIn } from '../app/api/session/route';
import { setDbForTests } from '../lib/db';
import { CHALLENGE_SECONDS, createChallenge, sep53Hash, sessionAddressFromToken, sessionToken, verifyChallenge } from '../lib/wallet-session';

const DAY = 86_400;
const USDC = 1_000_000n;
const now = () => Math.floor(Date.now() / 1000);
const sepSign = (kp: Keypair, message: string) => Buffer.from(kp.sign(sep53Hash(message))).toString('base64');

let db: Db;
let client: PGlite;
const saved = { ...process.env };

beforeAll(async () => {
  ({ db, client } = await openPgliteDb());
  setDbForTests(db);
}, 60_000);
afterAll(async () => {
  setDbForTests(undefined);
  await client.close();
});
beforeEach(async () => {
  await client.exec('truncate table outcomes, shares, clearing_results, escrows, protections, bids, requests restart identity cascade');
});
afterEach(() => {
  process.env = { ...saved };
});

/** A real escrow adapter: wallets must sign in. */
function realWallets() {
  process.env.ESCROW_ADAPTER = 'trustless-work';
  process.env.SESSION_SECRET = 'x'.repeat(40);
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

/** Full sign-in through the routes; returns the Cookie header to send afterwards. */
async function login(kp: Keypair): Promise<string> {
  const c = await (await challengeRoute(post('/api/session/challenge', { address: kp.publicKey() }))).json();
  const res = await signIn(post('/api/session', { token: c.token, signature: sepSign(kp, c.message) }));
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie')!;
  expect(setCookie).toMatch(/HttpOnly/);
  expect(setCookie).toMatch(/SameSite=Lax/);
  return setCookie.split(';')[0]!;
}

function requestBody(buyer?: string) {
  const auctionEnd = now() + 3 * DAY;
  return {
    ...(buyer ? { buyer } : {}),
    templateId: 'wildfire.perimeter',
    lat: '34.052235',
    lon: '-118.5',
    limit: (100_000n * USDC).toString(),
    maxRateBps: 500,
    auctionEnd,
    termStart: auctionEnd + 14 * DAY,
    termEnd: auctionEnd + 14 * DAY + 365 * DAY,
    exposure: { kind: 'home', declaredValue: (450_000n * USDC).toString() },
    exposed: true,
  };
}

describe('wallet sign-in (SEP-53 challenge)', () => {
  it('accepts a signature from the challenged account, and an older plain SHA-256 signature', () => {
    realWallets();
    const kp = Keypair.random();
    const c = createChallenge(kp.publicKey(), now());
    expect(c.message).toContain(kp.publicKey());
    expect(verifyChallenge(c.token, sepSign(kp, c.message), now())).toBe(kp.publicKey());
    const plain = Buffer.from(kp.sign(createHash('sha256').update(c.message, 'utf8').digest())).toString('base64');
    expect(verifyChallenge(c.token, plain, now())).toBe(kp.publicKey());
  });

  it('refuses another account, an expired challenge and a tampered token', () => {
    realWallets();
    const kp = Keypair.random();
    const c = createChallenge(kp.publicKey(), now());
    expect(() => verifyChallenge(c.token, sepSign(Keypair.random(), c.message), now())).toThrow(/does not match/);
    expect(() => verifyChallenge(c.token, sepSign(kp, c.message), now() + CHALLENGE_SECONDS + 1)).toThrow(/expired/);
    const other = createChallenge(Keypair.random().publicKey(), now());
    const forged = `${other.token.split('.')[0]}.${c.token.split('.')[1]}`;
    expect(() => verifyChallenge(forged, sepSign(kp, c.message), now())).toThrow(/not valid/);
  });

  it('a session cookie names its address until it expires and cannot be forged', () => {
    realWallets();
    const a = Keypair.random().publicKey();
    const t = sessionToken(a, now());
    expect(sessionAddressFromToken(t, now())).toBe(a);
    expect(sessionAddressFromToken(t, now() + 13 * 3600)).toBeUndefined();
    const b = Keypair.random().publicKey();
    const forged = `${Buffer.from(JSON.stringify({ k: 'session', a: b, exp: now() + 999 })).toString('base64url')}.${t.split('.')[1]}`;
    expect(sessionAddressFromToken(forged, now())).toBeUndefined();
  });

  it('refuses to sign sessions without SESSION_SECRET on a real escrow', () => {
    process.env.ESCROW_ADAPTER = 'trustless-work';
    delete process.env.SESSION_SECRET;
    expect(() => createChallenge(Keypair.random().publicKey(), now())).toThrow(/SESSION_SECRET/);
  });

  it('GET /api/session reports the signed-in wallet; DELETE signs out; simulated wallets are refused on a real escrow', async () => {
    realWallets();
    const kp = Keypair.random();
    const cookie = await login(kp);
    expect(await (await whoAmI(new Request('http://localhost/api/session', { headers: { cookie } }))).json()).toMatchObject({ address: kp.publicKey() });
    expect((await signOut()).headers.get('set-cookie')).toMatch(/Max-Age=0/);
    expect((await signIn(post('/api/session', { devAddress: kp.publicKey() }))).status).toBe(403);
  });
});

describe('who may open a request', () => {
  it('on a real escrow: 401 without a wallet, 403 for another address, and the signed-in wallet is the buyer', async () => {
    realWallets();
    const kp = Keypair.random();
    expect((await createRequestRoute(post('/api/requests', requestBody(kp.publicKey())))).status).toBe(401);
    const cookie = await login(kp);
    const someoneElse = Keypair.random().publicKey();
    expect((await createRequestRoute(post('/api/requests', requestBody(someoneElse), { cookie }))).status).toBe(403);
    const res = await createRequestRoute(post('/api/requests', requestBody(), { cookie }));
    expect(res.status).toBe(201);
    expect((await res.json()).request.buyer).toBe(kp.publicKey());
    expect((await listRequestsByStatus(db, 'open')).map((r) => r.buyer)).toEqual([kp.publicKey()]);
  });

  it('with the in-memory escrow and no session, the address in the body is accepted (simulated wallets)', async () => {
    process.env.ESCROW_ADAPTER = 'memory';
    expect((await createRequestRoute(post('/api/requests', requestBody(Keypair.random().publicKey())))).status).toBe(201);
  });
});

describe('demo clock operator token', () => {
  it('on a real escrow, switching the clock needs the operator token', async () => {
    realWallets();
    process.env.STELLAR_NETWORK = 'testnet';
    process.env.DEMO_CLOCK_ENABLED = '1';
    process.env.RESOLVER_TOKEN = 'operator-token';
    const denied = await postClock(post('/api/demo-clock', { enabled: false }));
    expect(denied.status).toBe(401);
    expect((await denied.json()).needsToken).toBe(true);
    expect((await postClock(post('/api/demo-clock', { enabled: false }, { authorization: 'Bearer wrong' }))).status).toBe(401);
    expect((await postClock(post('/api/demo-clock', { enabled: false }, { authorization: 'Bearer operator-token' }))).status).toBe(200);
  });
});
