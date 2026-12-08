// Solana deployment (D35): NEXT_PUBLIC_CHAIN=solana switches addresses, sign-in and explorer links. The chain is read
// once at import, so each test loads the modules fresh with the variable set.
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { createPrivateKey, sign } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
/** Signs the raw UTF-8 message with the account's Ed25519 key, as Phantom's signMessage does. */
function walletSign(kp: Keypair, message: string): string {
  const key = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, Buffer.from(kp.secretKey.subarray(0, 32))]), format: 'der', type: 'pkcs8' });
  return sign(null, Buffer.from(message, 'utf8'), key).toString('base64');
}

const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_CHAIN', 'solana');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Solana chain (D35)', () => {
  it('accepts Solana addresses and refuses Stellar ones', async () => {
    const { isChainAddress, explorerLink, isOnChainId } = await import('../lib/chain');
    const a = Keypair.generate().publicKey.toBase58();
    expect(isChainAddress(a)).toBe(true);
    expect(isChainAddress(`G${'A'.repeat(55)}`)).toBe(false);
    expect(explorerLink(a)).toBe(`https://explorer.solana.com/address/${a}?cluster=devnet`);
    const sig = bs58.encode(Buffer.alloc(64, 7));
    expect(explorerLink(sig)).toContain('/tx/');
    expect(isOnChainId('mem-1')).toBe(false);
  });

  it('signs in with a Solana wallet signature over the challenge', async () => {
    const { createChallenge, verifyChallenge, isAddress } = await import('../lib/wallet-session');
    const kp = Keypair.generate();
    const address = kp.publicKey.toBase58();
    expect(isAddress(address)).toBe(true);
    const { token, message } = createChallenge(address, now());
    expect(message).toContain('Solana account');
    expect(message).toContain('Network: Solana Devnet');
    expect(verifyChallenge(token, walletSign(kp, message), now())).toBe(address);
    expect(() => verifyChallenge(token, walletSign(Keypair.generate(), message), now())).toThrow(/does not match/);
  }, 30_000); // a fresh import of the session module loads the Stellar SDK

  it('words the sign-in message so Phantom does not parse it as Sign-In With Solana', async () => {
    const { createChallenge } = await import('../lib/wallet-session');
    const address = Keypair.generate().publicKey.toBase58();
    const { message } = createChallenge(address, now());
    const lines = message.split('\n');
    // Phantom treats "<domain> wants you to sign in with your Solana account:" as SIWS and refuses a message
    // that does not then follow that format ("cannot be shown due to invalid formatting").
    expect(message).not.toMatch(/wants you to sign in with your Solana account:/);
    expect(lines[0]).toBe('Sign in to Parasol with your Solana account:');
    expect(lines[1]).toBe(address);
    expect(message).not.toMatch(/\r/);
    expect(lines.every((l) => l === l.trimEnd())).toBe(true);
  }, 30_000);

  it('refuses a 44-character string that is not a 32-byte key', async () => {
    const { isAddress } = await import('../lib/wallet-session');
    expect(isAddress('1'.repeat(44))).toBe(false);
  }, 30_000);
});
