// End to end against a running cluster (D35): the deployed parasol_escrow program and this adapter together.
// Skipped unless SOLANA_E2E=1. Needs:
//   SOLANA_RPC_URL     http://127.0.0.1:8899 (solana-test-validator) or the devnet endpoint
//   SOLANA_PROGRAM_ID  the deployed program
//   SOLANA_E2E_ADMIN   path to a funded keypair JSON (pays every fee and is the test USDC mint authority)
// Every other key is generated fresh and holds no SOL: the admin pays all fees, as in the app.
import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, createMint, getAccount, getAssociatedTokenAddressSync, getOrCreateAssociatedTokenAccount, mintTo } from '@solana/spl-token';
import { SolanaEscrow } from '../src/solana-escrow';
import { encodeResolve } from '../src/codec';

const run = process.env.SOLANA_E2E === '1';
const USDC = 1_000_000n;

describe.skipIf(!run)('parasol_escrow on a live cluster', () => {
  let conn: Connection;
  let admin: Keypair;
  let mint: PublicKey;
  let escrow: SolanaEscrow;
  const resolver = Keypair.generate();
  const arbiter = Keypair.generate();
  const platform = Keypair.generate();
  const buyer = Keypair.generate();
  const backer = Keypair.generate();
  const backer2 = Keypair.generate();
  const stranger = Keypair.generate();
  const tag = Date.now().toString(36);

  const balance = async (owner: PublicKey) => {
    try {
      return (await getAccount(conn, getAssociatedTokenAddressSync(mint, owner))).amount;
    } catch {
      return 0n;
    }
  };

  /** Plays the wallet: adds the expected signer's signature to the prepared transaction. */
  const walletSign = (xdr: string, kp: Keypair) => {
    const tx = Transaction.from(Buffer.from(xdr, 'base64'));
    tx.partialSign(kp);
    return tx.serialize().toString('base64');
  };

  async function fundedBid(id: string, from: Keypair, amount: bigint) {
    const escrowId = await escrow.create({ engagementId: id, kind: 'bid', receiver: from.publicKey.toBase58(), amount, title: `e2e ${id}`, parties: [buyer.publicKey.toBase58()] });
    const tx = await escrow.prepareFund(escrowId, from.publicKey.toBase58(), amount);
    await escrow.submitSigned(tx, walletSign(tx.xdr, from));
    return escrowId;
  }

  beforeAll(async () => {
    conn = new Connection(process.env.SOLANA_RPC_URL!, 'confirmed');
    admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.SOLANA_E2E_ADMIN!, 'utf8')) as number[]));
    mint = await createMint(conn, admin, admin.publicKey, null, 6);
    for (const kp of [buyer, backer, backer2]) {
      const ata = await getOrCreateAssociatedTokenAccount(conn, admin, mint, kp.publicKey);
      await mintTo(conn, admin, mint, ata.address, admin, 1_000n * USDC);
    }
    escrow = new SolanaEscrow({
      rpc: conn,
      programId: new PublicKey(process.env.SOLANA_PROGRAM_ID!),
      mint,
      admin,
      resolver,
      arbiter: arbiter.publicKey,
      platform: platform.publicKey,
    });
  }, 120_000);

  it('funds and releases a bid to its backer', async () => {
    const id = await fundedBid(`bid:${tag}:1`, backer, 100n * USDC);
    expect(await escrow.get(id)).toMatchObject({ status: 'funded', funded: 100n * USDC });
    expect(await balance(backer.publicKey)).toBe(900n * USDC);
    await escrow.releaseToReceiver(id, 'a'.repeat(64));
    expect(await escrow.get(id)).toMatchObject({ status: 'released', funded: 0n, evidenceRef: 'a'.repeat(64) });
    expect(await balance(backer.publicKey)).toBe(1_000n * USDC);
  }, 120_000);

  it('pays the buyer through a dispute the arbiter resolves', async () => {
    const id = await fundedBid(`bid:${tag}:2`, backer, 50n * USDC);
    await escrow.openDispute(id, 'b'.repeat(64));
    const tx = await escrow.prepareResolve(id, [
      { to: buyer.publicKey.toBase58(), amount: 40n * USDC },
      { to: backer.publicKey.toBase58(), amount: 10n * USDC },
    ]);
    await escrow.submitSigned(tx, walletSign(tx.xdr, arbiter));
    const state = await escrow.get(id);
    expect(state.status).toBe('resolved');
    expect(state.payouts).toEqual([
      { to: buyer.publicKey.toBase58(), amount: 40n * USDC },
      { to: backer.publicKey.toBase58(), amount: 10n * USDC },
    ]);
    expect(await balance(buyer.publicKey)).toBe(1_040n * USDC);
  }, 120_000);

  it('splits a deposit to backers registered before the dispute, and then freezes the parties', async () => {
    const id = await escrow.create({ engagementId: `deposit:${tag}`, kind: 'deposit', receiver: buyer.publicKey.toBase58(), amount: 10n * USDC, title: 'e2e deposit' });
    const tx = await escrow.prepareFund(id, buyer.publicKey.toBase58(), 10n * USDC);
    await escrow.submitSigned(tx, walletSign(tx.xdr, buyer));
    await escrow.addParties!(id, [backer.publicKey.toBase58(), backer2.publicKey.toBase58()]);
    await escrow.openDispute(id, 'c'.repeat(64));
    await expect(escrow.addParties!(id, [stranger.publicKey.toBase58()])).rejects.toThrow(/frozen/);
    const res = await escrow.prepareResolve(id, [
      { to: backer.publicKey.toBase58(), amount: 6n * USDC },
      { to: backer2.publicKey.toBase58(), amount: 3n * USDC },
      { to: platform.publicKey.toBase58(), amount: 1n * USDC },
    ]);
    await escrow.submitSigned(res, walletSign(res.xdr, arbiter));
    expect(await balance(platform.publicKey)).toBe(1n * USDC);
  }, 120_000);

  it('refuses on chain a resolution to an address that is not a party', async () => {
    const id = await fundedBid(`bid:${tag}:3`, backer2, 5n * USDC);
    await escrow.openDispute(id, 'd'.repeat(64));
    // Built by hand, skipping the adapter's own check, so the program alone must refuse it.
    const strangerAta = await getOrCreateAssociatedTokenAccount(conn, admin, mint, stranger.publicKey);
    const vault = PublicKey.findProgramAddressSync([Buffer.from('vault'), new PublicKey(id).toBuffer()], new PublicKey(process.env.SOLANA_PROGRAM_ID!))[0];
    const ix = new TransactionInstruction({
      programId: new PublicKey(process.env.SOLANA_PROGRAM_ID!),
      keys: [
        { pubkey: arbiter.publicKey, isSigner: true, isWritable: false },
        { pubkey: new PublicKey(id), isSigner: false, isWritable: true },
        { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: strangerAta.address, isSigner: false, isWritable: true },
      ],
      data: encodeResolve([5n * USDC]),
    });
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
    const tx = new Transaction({ feePayer: admin.publicKey, blockhash, lastValidBlockHeight }).add(ix);
    tx.sign(admin, arbiter);
    await expect(conn.sendRawTransaction(tx.serialize())).rejects.toThrow(/not a party|0x1783|custom program error/);
    expect(await balance(stranger.publicKey)).toBe(0n);
  }, 120_000);

  it('refuses funding by anyone but the receiver', async () => {
    const id = await escrow.create({ engagementId: `bid:${tag}:4`, kind: 'bid', receiver: backer.publicKey.toBase58(), amount: 1n * USDC, title: 'e2e', parties: [buyer.publicKey.toBase58()] });
    await expect(escrow.prepareFund(id, buyer.publicKey.toBase58(), 1n * USDC)).rejects.toThrow(/receiver/);
  }, 120_000);
});
