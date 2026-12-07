// "Get test funds" on Solana devnet (D35, D18). Parasol's admin key is the mint authority of its own test USDC
// mint, so one click mints test USDC straight into the visitor's wallet: no signature, no SOL, no captcha. Every
// fee is paid by the admin key. Refused unless the configured mint is one the admin controls.
import { Connection, Transaction, type PublicKey } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
} from '@solana/spl-token';
import { solanaConfigFromEnv } from '@parasol/escrow-solana';
import { formatScaled, USDC_DECIMALS } from './units';

/** Test USDC minted per click, and the balance above which no more is minted (base units, SPEC §1). */
export const FAUCET_AMOUNT = 1_000n * 10n ** BigInt(USDC_DECIMALS);
export const FAUCET_CAP = 5_000n * 10n ** BigInt(USDC_DECIMALS);

/** Same shape as the Stellar onboarding (lib/wallet-onboarding.ts); `xlm` carries the SOL balance here. */
export type SolanaBalances = { xlm: string; usdc: string | null };

async function balances(conn: Connection, owner: PublicKey, mint: PublicKey): Promise<{ view: SolanaBalances; usdc: bigint }> {
  const lamports = await conn.getBalance(owner, 'confirmed');
  let usdc = 0n;
  let has = false;
  try {
    const acc = await getAccount(conn, getAssociatedTokenAddressSync(mint, owner), 'confirmed');
    usdc = acc.amount;
    has = true;
  } catch {
    // no token account yet
  }
  return { view: { xlm: formatScaled(BigInt(lamports), 9), usdc: has ? formatScaled(usdc, USDC_DECIMALS) : null }, usdc };
}

export async function solanaTestFunds(address: string): Promise<{ hash: string; balances: SolanaBalances }> {
  const cfg = solanaConfigFromEnv(process.env);
  const conn = cfg.rpc as Connection;
  const { PublicKey } = await import('@solana/web3.js');
  const owner = new PublicKey(address);
  const mint = await getMint(conn, cfg.mint, 'confirmed');
  if (!mint.mintAuthority?.equals(cfg.admin.publicKey)) {
    throw new Error('This deployment uses a test USDC mint Parasol does not control. Get test USDC at faucet.circle.com (Solana Devnet).');
  }
  const before = await balances(conn, owner, cfg.mint);
  if (before.usdc >= FAUCET_CAP) throw new Error(`This wallet already holds ${before.view.usdc} test USDC, enough to try every flow.`);
  const ata = getAssociatedTokenAddressSync(cfg.mint, owner);
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: cfg.admin.publicKey, blockhash, lastValidBlockHeight }).add(
    createAssociatedTokenAccountIdempotentInstruction(cfg.admin.publicKey, ata, owner, cfg.mint),
    createMintToInstruction(cfg.mint, ata, cfg.admin.publicKey, FAUCET_AMOUNT),
  );
  tx.sign(cfg.admin);
  const hash = await conn.sendRawTransaction(tx.serialize());
  const res = await conn.confirmTransaction({ signature: hash, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`The test-funds transaction failed: ${JSON.stringify(res.value.err)}`);
  return { hash, balances: (await balances(conn, owner, cfg.mint)).view };
}

/**
 * Tops a demo counterparty (D36) up to `needed` test USDC with the admin's mint authority. No-op when it already
 * holds enough. Server-side only; the demo routes call it before a demo bot funds an escrow.
 */
export async function ensureTestUsdc(address: string, needed: bigint): Promise<void> {
  const cfg = solanaConfigFromEnv(process.env);
  const conn = cfg.rpc as Connection;
  const { PublicKey } = await import('@solana/web3.js');
  const owner = new PublicKey(address);
  const have = (await balances(conn, owner, cfg.mint)).usdc;
  if (have >= needed) return;
  const ata = getAssociatedTokenAddressSync(cfg.mint, owner);
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: cfg.admin.publicKey, blockhash, lastValidBlockHeight }).add(
    createAssociatedTokenAccountIdempotentInstruction(cfg.admin.publicKey, ata, owner, cfg.mint),
    createMintToInstruction(cfg.mint, ata, cfg.admin.publicKey, needed - have + FAUCET_AMOUNT),
  );
  tx.sign(cfg.admin);
  const hash = await conn.sendRawTransaction(tx.serialize());
  const res = await conn.confirmTransaction({ signature: hash, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`minting test USDC to a demo counterparty failed: ${JSON.stringify(res.value.err)}`);
}

/** The admin's devnet SOL in lamports: the demo refuses new scenarios when it runs low (D36). */
export async function adminLamports(): Promise<number> {
  const cfg = solanaConfigFromEnv(process.env);
  return (cfg.rpc as Connection).getBalance(cfg.admin.publicKey, 'confirmed');
}
