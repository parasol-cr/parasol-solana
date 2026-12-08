// Wallet login (D8, D16): the connected Stellar wallet is the account. The server proves the visitor holds the
// address by asking the wallet to sign a short message (SEP-53, as Varial's signMessage does), then keeps the
// address in a signed, HttpOnly cookie. No password, no key ever reaches Parasol, and nothing is stored.
// On Solana (D35) the wallet (Phantom, Solflare) signs the raw UTF-8 message with the account's Ed25519 key.
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify as edVerify } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import bs58 from 'bs58';
import { CHAIN, isChainAddress, networkLabel } from './chain';
import { escrowAdapterName } from './ops-config';

export const SESSION_COOKIE = 'parasol_session';
export const SESSION_SECONDS = 12 * 60 * 60;
export const CHALLENGE_SECONDS = 5 * 60;
const DEV_SECRET = 'parasol-dev-session-secret-in-memory-escrow-only';

/** An account address on this deployment's chain; Solana addresses must also decode to 32 bytes. */
export const isAddress = (a: unknown): a is string => isChainAddress(a) && (CHAIN !== 'solana' || solanaKeyBytes(a) !== undefined);

function solanaKeyBytes(a: string): Buffer | undefined {
  try {
    const b = Buffer.from(bs58.decode(a));
    return b.length === 32 ? b : undefined;
  } catch {
    return undefined;
  }
}

/** DER prefix of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Ed25519 check of a signature over the raw message bytes, as Solana wallets sign. */
export function verifySolanaMessage(address: string, message: string, sig: Buffer): boolean {
  const raw = solanaKeyBytes(address);
  if (!raw || sig.length !== 64) return false;
  try {
    const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
    return edVerify(null, Buffer.from(message, 'utf8'), key, sig);
  } catch {
    return false;
  }
}

/** True when the app runs on the in-memory escrow (local development and tests): wallets are simulated. */
export const devWallets = (): boolean => escrowAdapterName() === 'memory';

/**
 * The key that signs challenges and session cookies. Required with a real escrow adapter; the in-memory
 * escrow (dev, tests) falls back to a fixed development key, since its "wallets" are simulated anyway.
 */
function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (devWallets()) return DEV_SECRET;
  throw new Error('SESSION_SECRET must be set (at least 32 characters) to sign wallet sessions');
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const mac = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

function seal(data: object): string {
  const payload = b64url(JSON.stringify(data));
  return `${payload}.${mac(payload)}`;
}

function open<T>(token: string | undefined | null): T | undefined {
  if (!token) return undefined;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return undefined;
  const want = Buffer.from(mac(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return undefined;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
  } catch {
    return undefined;
  }
}

type ChallengePayload = { k: 'challenge'; a: string; n: string; iat: number; exp: number };
type SessionPayload = { k: 'session'; a: string; exp: number };

/**
 * The exact text the wallet signs. Rebuilt on the server from the sealed challenge, never taken from the client.
 * The first line must not read "<x> wants you to sign in with your Solana account:": Phantom then parses the
 * text as a Sign-In With Solana message, and since this one does not follow that format (no domain, URI,
 * version or chain id, an extra "Network" line) it refuses to show it ("invalid formatting").
 */
export function challengeMessage(c: { a: string; n: string; iat: number; exp: number }): string {
  return [
    `Sign in to Parasol with your ${CHAIN === 'solana' ? 'Solana' : 'Stellar'} account:`,
    c.a,
    '',
    'Signing proves you hold this account. It moves no funds and costs nothing.',
    '',
    `Network: ${networkLabel()}`,
    `Nonce: ${c.n}`,
    `Issued At: ${new Date(c.iat * 1000).toISOString()}`,
    `Expiration Time: ${new Date(c.exp * 1000).toISOString()}`,
  ].join('\n');
}

export function createChallenge(address: string, now: number): { token: string; message: string } {
  if (!isAddress(address)) throw new Error(CHAIN === 'solana' ? 'address must be a Solana account (base58)' : 'address must be a Stellar account (G…, 56 characters)');
  const c: ChallengePayload = { k: 'challenge', a: address, n: randomBytes(16).toString('hex'), iat: now, exp: now + CHALLENGE_SECONDS };
  return { token: seal(c), message: challengeMessage(c) };
}

/** SEP-53: the wallet signs SHA-256("Stellar Signed Message:\n" + message). */
export function sep53Hash(message: string): Buffer {
  return createHash('sha256').update(Buffer.concat([Buffer.from('Stellar Signed Message:\n', 'utf8'), Buffer.from(message, 'utf8')])).digest();
}

/** Accepts the signature as base64 (wallets), hex or base58 (Solana tools). */
function signatureBytes(signature: string): Buffer | undefined {
  const s = signature.trim();
  if (/^[0-9a-f]{128}$/i.test(s)) return Buffer.from(s, 'hex');
  const b = Buffer.from(s, 'base64');
  if (b.length === 64) return b;
  try {
    const b58 = Buffer.from(bs58.decode(s));
    return b58.length === 64 ? b58 : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Checks a signed challenge and returns the proven address. Throws a plain-words error otherwise.
 * Older wallet versions signed SHA-256(message) without the SEP-53 prefix; both are accepted.
 */
export function verifyChallenge(token: string, signature: string, now: number): string {
  const c = open<ChallengePayload>(token);
  if (!c || c.k !== 'challenge' || !isAddress(c.a)) throw new Error('This sign-in request is not valid. Connect again.');
  if (now > c.exp) throw new Error('This sign-in request expired. Connect again.');
  const sig = signatureBytes(signature);
  if (!sig) throw new Error('The wallet signature is not readable.');
  const message = challengeMessage(c);
  if (CHAIN === 'solana') {
    if (!verifySolanaMessage(c.a, message, sig)) throw new Error('The signature does not match this account.');
    return c.a;
  }
  const key = Keypair.fromPublicKey(c.a);
  const ok = key.verify(sep53Hash(message), sig) || key.verify(createHash('sha256').update(message, 'utf8').digest(), sig);
  if (!ok) throw new Error('The signature does not match this account.');
  return c.a;
}

export function sessionToken(address: string, now: number): string {
  return seal({ k: 'session', a: address, exp: now + SESSION_SECONDS } satisfies SessionPayload);
}

export function sessionAddressFromToken(token: string | undefined | null, now: number): string | undefined {
  const s = open<SessionPayload>(token);
  return s && s.k === 'session' && isAddress(s.a) && now <= s.exp ? s.a : undefined;
}

function readCookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** The signed-in wallet address of a request, if any. */
export function sessionAddress(req: Request, now = Math.floor(Date.now() / 1000)): string | undefined {
  return sessionAddressFromToken(readCookie(req.headers.get('cookie'), SESSION_COOKIE), now);
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure}`;
}

export function clearedSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/**
 * Who may act as `claimed` (the buyer of a new request, the backer of a bid): the signed-in wallet only.
 * With the in-memory escrow and no session, the claimed address is accepted (simulated wallets).
 * Returns an error response, or undefined when allowed.
 */
export function walletGate(req: Request, claimed: unknown, role: 'buyer' | 'backer'): Response | undefined {
  const signedIn = sessionAddress(req);
  if (!signedIn) {
    if (devWallets()) return undefined;
    return Response.json({ error: `Connect your wallet first: the ${role} is the signed-in wallet.` }, { status: 401 });
  }
  if (claimed !== undefined && claimed !== signedIn) {
    return Response.json({ error: `The ${role} must be your connected wallet (${signedIn}).` }, { status: 403 });
  }
  return undefined;
}

/**
 * Who is acting on an existing bid or request (withdraw, cancel): the signed-in wallet. The handler then
 * checks it against the bid's backer or the request's buyer. With the in-memory escrow and no session,
 * `actor` is undefined (simulated wallets) and the ownership check is skipped.
 */
export function actingWallet(req: Request, role: 'buyer' | 'backer'): { actor: string | undefined } | { denied: Response } {
  const signedIn = sessionAddress(req);
  if (signedIn) return { actor: signedIn };
  if (devWallets()) return { actor: undefined };
  return { denied: Response.json({ error: `Connect your wallet first: only the ${role} can do this.` }, { status: 401 }) };
}
