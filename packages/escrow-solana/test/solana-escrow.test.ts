// Unit tests for the Solana adapter (D35) against a fake RPC: Borsh layout, who signs, what is sent, and the
// checks that run before anything reaches the chain. The program itself is tested with `anchor test` (solana/).
import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { SolanaEscrow, programError, type SolanaRpc } from '../src/solana-escrow';
import { keypairFromSecret, solanaConfigFromEnv } from '../src/config';
import * as codec from '../src/codec';
import bs58 from 'bs58';

const programId = Keypair.generate().publicKey;
const mint = Keypair.generate().publicKey;
const admin = Keypair.generate();
const resolver = Keypair.generate();
const arbiter = Keypair.generate();
const platform = Keypair.generate().publicKey;
const backer = Keypair.generate();
const buyer = Keypair.generate();

type Sent = { tx: Transaction };

function fakeRpc(accounts = new Map<string, Buffer>()) {
  const sent: Sent[] = [];
  const rpc: SolanaRpc = {
    getAccountInfo: (async (k: PublicKey) => {
      const data = accounts.get(k.toBase58());
      return data ? { data, owner: programId, lamports: 1, executable: false, rentEpoch: 0 } : null;
    }) as SolanaRpc['getAccountInfo'],
    getLatestBlockhash: (async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 100 })) as SolanaRpc['getLatestBlockhash'],
    sendRawTransaction: (async (raw: Buffer) => {
      const tx = Transaction.from(raw);
      sent.push({ tx });
      return bs58.encode(tx.signature!);
    }) as SolanaRpc['sendRawTransaction'],
    confirmTransaction: (async () => ({ context: { slot: 1 }, value: { err: null } })) as SolanaRpc['confirmTransaction'],
  };
  return { rpc, sent, accounts };
}

function adapter(rpc: SolanaRpc) {
  return new SolanaEscrow({ rpc, programId, mint, admin, resolver, arbiter: arbiter.publicKey, platform });
}

function account(over: Partial<codec.EscrowAccount> = {}): codec.EscrowAccount {
  return {
    admin: admin.publicKey,
    resolver: resolver.publicKey,
    arbiter: arbiter.publicKey,
    receiver: backer.publicKey,
    mint,
    vault: Keypair.generate().publicKey,
    engagementHash: codec.sha256('bid:1'),
    engagementId: 'bid:1',
    title: 'Parasol bid 1 on request 1',
    kind: 'bid',
    status: 'created',
    amount: 100_000_000n,
    funded: 0n,
    evidence: '',
    parties: [buyer.publicKey],
    payouts: [],
    bump: 255,
    vaultBump: 254,
    ...over,
  };
}

function withEscrow(over: Partial<codec.EscrowAccount> = {}) {
  const f = fakeRpc();
  const a = adapter(f.rpc);
  const id = a.escrowAddress(over.engagementId ?? 'bid:1');
  f.accounts.set(id.toBase58(), codec.encodeEscrowAccount(account(over)));
  return { ...f, a, id: id.toBase58() };
}

describe('codec', () => {
  it('uses Anchor discriminators', () => {
    expect(codec.discriminator('global', 'create').toString('hex')).toBe(codec.sha256('global:create').subarray(0, 8).toString('hex'));
    expect(codec.encodeFund(5n).subarray(8).readBigUInt64LE()).toBe(5n);
  });

  it('round-trips an escrow account', () => {
    const e = account({ status: 'resolved', payouts: [{ to: buyer.publicKey, amount: 7n }], evidence: 'abc' });
    const back = codec.decodeEscrow(codec.encodeEscrowAccount(e));
    expect(back.status).toBe('resolved');
    expect(back.payouts[0]!.to.equals(buyer.publicKey)).toBe(true);
    expect(back.payouts[0]!.amount).toBe(7n);
    expect(back.parties.map((p) => p.toBase58())).toEqual([buyer.publicKey.toBase58()]);
    expect(back.evidence).toBe('abc');
  });

  it('refuses amounts outside u64 and foreign accounts', () => {
    expect(() => codec.encodeFund(-1n)).toThrow(/u64/);
    expect(() => codec.encodeFund(1n << 64n)).toThrow(/u64/);
    expect(() => codec.decodeEscrow(Buffer.alloc(200))).toThrow(/not a Parasol escrow/);
  });

  it('truncates titles on character boundaries', () => {
    expect(codec.truncateUtf8('ñññ', 5)).toBe('ññ');
  });
});

describe('SolanaEscrow', () => {
  it('requires distinct Parasol keys', () => {
    const { rpc } = fakeRpc();
    expect(() => new SolanaEscrow({ rpc, programId, mint, admin, resolver: admin, arbiter: arbiter.publicKey, platform })).toThrow(/distinct/);
  });

  it('creates an escrow signed and paid by the admin, at the engagement PDA', async () => {
    const { rpc, sent } = fakeRpc();
    const a = adapter(rpc);
    const id = await a.create({ engagementId: 'bid:9', kind: 'bid', receiver: backer.publicKey.toBase58(), amount: 5n, title: 't', parties: [buyer.publicKey.toBase58()] });
    expect(id).toBe(a.escrowAddress('bid:9').toBase58());
    const tx = sent[0]!.tx;
    expect(tx.feePayer!.equals(admin.publicKey)).toBe(true);
    expect(tx.verifySignatures()).toBe(true);
    const ix = tx.instructions.find((i) => i.programId.equals(programId))!;
    expect(ix.data.subarray(0, 8).equals(codec.discriminator('global', 'create'))).toBe(true);
    expect(ix.keys[1]!.pubkey.toBase58()).toBe(id);
    expect(ix.keys[3]!.pubkey.equals(a.vaultAddress(new PublicKey(id)))).toBe(true);
  });

  it('adds the platform as a party of every deposit, and never a Parasol key', async () => {
    const { rpc, sent } = fakeRpc();
    const a = adapter(rpc);
    await a.create({ engagementId: 'deposit:1', kind: 'deposit', receiver: buyer.publicKey.toBase58(), amount: 5n, title: 'd' });
    const data = sent[0]!.tx.instructions.find((i) => i.programId.equals(programId))!.data;
    expect(data.includes(platform.toBuffer())).toBe(true);
    await expect(
      a.create({ engagementId: 'bid:2', kind: 'bid', receiver: backer.publicKey.toBase58(), amount: 5n, title: 'x', parties: [arbiter.publicKey.toBase58()] }),
    ).rejects.toThrow(/Parasol key/);
    await expect(a.create({ engagementId: 'bid:3', kind: 'bid', receiver: resolver.publicKey.toBase58(), amount: 5n, title: 'x' })).rejects.toThrow(/distinct/);
  });

  it('returns the existing escrow on a retried create, and refuses other terms', async () => {
    const { a, id, sent } = withEscrow();
    expect(await a.create({ engagementId: 'bid:1', kind: 'bid', receiver: backer.publicKey.toBase58(), amount: 100_000_000n, title: 'x' })).toBe(id);
    expect(sent).toHaveLength(0);
    await expect(a.create({ engagementId: 'bid:1', kind: 'bid', receiver: backer.publicKey.toBase58(), amount: 1n, title: 'x' })).rejects.toThrow(/other terms/);
  });

  it('prepares funding for the receiver only, with the full amount, admin as fee payer', async () => {
    const { a, id } = withEscrow();
    await expect(a.prepareFund(id, backer.publicKey.toBase58(), 1n)).rejects.toThrow(/full amount/);
    await expect(a.prepareFund(id, buyer.publicKey.toBase58(), 100_000_000n)).rejects.toThrow(/receiver/);
    const tx = await a.prepareFund(id, backer.publicKey.toBase58(), 100_000_000n);
    expect(tx).toMatchObject({ escrowId: id, action: 'fund', signer: backer.publicKey.toBase58() });
    const t = Transaction.from(Buffer.from(tx.xdr, 'base64'));
    expect(t.feePayer!.equals(admin.publicKey)).toBe(true);
    const ix = t.instructions.find((i) => i.programId.equals(programId))!;
    expect(ix.keys[1]!.pubkey.equals(getAssociatedTokenAddressSync(mint, backer.publicKey))).toBe(true);
  });

  it('submits only an unchanged transaction signed by the expected signer', async () => {
    const { a, id, sent } = withEscrow();
    const tx = await a.prepareFund(id, backer.publicKey.toBase58(), 100_000_000n);
    const t = Transaction.from(Buffer.from(tx.xdr, 'base64'));
    await expect(a.submitSigned(tx, tx.xdr)).rejects.toThrow(/expected signer/);

    const wrong = Transaction.from(Buffer.from(tx.xdr, 'base64'));
    wrong.addSignature(backer.publicKey, Buffer.alloc(64, 1)); // a forged signature
    await expect(a.submitSigned(tx, wrong.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'))).rejects.toThrow(/invalid/);

    // Same program call without the compute-budget instruction: a different message.
    const tampered = new Transaction({ feePayer: admin.publicKey, blockhash: t.recentBlockhash!, lastValidBlockHeight: 100 }).add(t.instructions[1]!);
    tampered.partialSign(backer);
    await expect(a.submitSigned(tx, tampered.serialize({ requireAllSignatures: false }).toString('base64'))).rejects.toThrow(/differs/);

    t.partialSign(backer);
    const sig = await a.submitSigned(tx, t.serialize().toString('base64'));
    expect(sig).toBe(bs58.encode(sent[0]!.tx.signature!));
  });

  it('releases to the receiver, signed by admin and resolver', async () => {
    const { a, id, sent } = withEscrow({ status: 'funded', funded: 100_000_000n });
    await a.releaseToReceiver(id, 'a'.repeat(64));
    const tx = sent[0]!.tx;
    expect(tx.verifySignatures()).toBe(true);
    expect(tx.signatures.map((s) => s.publicKey.toBase58()).sort()).toEqual([admin.publicKey.toBase58(), resolver.publicKey.toBase58()].sort());
    const ix = tx.instructions.find((i) => i.programId.equals(programId))!;
    expect(ix.keys[3]!.pubkey.equals(getAssociatedTokenAddressSync(mint, backer.publicKey))).toBe(true);
    await expect(a.releaseToReceiver(id, 'x'.repeat(97))).rejects.toThrow(/evidence/);
  });

  it('prepares resolutions for registered parties only, summing to the balance', async () => {
    const { a, id } = withEscrow({ status: 'disputed', funded: 100_000_000n });
    const stranger = Keypair.generate().publicKey.toBase58();
    await expect(a.prepareResolve(id, [{ to: stranger, amount: 100_000_000n }])).rejects.toThrow(/not a party/);
    await expect(a.prepareResolve(id, [{ to: buyer.publicKey.toBase58(), amount: 1n }])).rejects.toThrow(/DistributionsMustEqualEscrowBalance/);
    const tx = await a.prepareResolve(id, [
      { to: buyer.publicKey.toBase58(), amount: 60_000_000n },
      { to: backer.publicKey.toBase58(), amount: 40_000_000n },
    ]);
    expect(tx.signer).toBe(arbiter.publicKey.toBase58());
    const t = Transaction.from(Buffer.from(tx.xdr, 'base64'));
    const ix = t.instructions.find((i) => i.programId.equals(programId))!;
    expect(ix.keys.slice(4).map((k) => k.pubkey.toBase58())).toEqual([
      getAssociatedTokenAddressSync(mint, buyer.publicKey).toBase58(),
      getAssociatedTokenAddressSync(mint, backer.publicKey).toBase58(),
    ]);
  });

  it('registers only new parties, and refuses once disputed', async () => {
    const funded = withEscrow({ status: 'funded', funded: 1n });
    expect(await funded.a.addParties(funded.id, [buyer.publicKey.toBase58(), backer.publicKey.toBase58()])).toBeUndefined();
    const fresh = Keypair.generate().publicKey.toBase58();
    expect(await funded.a.addParties(funded.id, [fresh])).toBeTypeOf('string');
    const disputed = withEscrow({ status: 'disputed', funded: 1n });
    await expect(disputed.a.addParties(disputed.id, [fresh])).rejects.toThrow(/frozen/);
  });

  it('reads the escrow state', async () => {
    const { a, id } = withEscrow({ status: 'released', evidence: 'ev', payouts: [{ to: backer.publicKey, amount: 9n }] });
    expect(await a.get(id)).toMatchObject({ id, kind: 'bid', status: 'released', evidenceRef: 'ev', payouts: [{ to: backer.publicKey.toBase58(), amount: 9n }] });
    await expect(a.get(Keypair.generate().publicKey.toBase58())).rejects.toThrow(/unknown escrow/);
  });

  it('extracts Anchor error messages from preflight logs', () => {
    expect(programError({ message: 'x', logs: ['Program log: AnchorError ... Error Message: recipient is not a party to this protection.'] })).toBe(
      'recipient is not a party to this protection',
    );
  });
});

describe('config', () => {
  const env = {
    SOLANA_CLUSTER: 'devnet',
    SOLANA_PROGRAM_ID: programId.toBase58(),
    SOLANA_ADMIN_SECRET: bs58.encode(admin.secretKey),
    SOLANA_RESOLVER_SECRET: JSON.stringify(Array.from(resolver.secretKey)),
    ARBITER_ADDRESS: arbiter.publicKey.toBase58(),
    PLATFORM_ADDRESS: platform.toBase58(),
  };

  it('reads base58 and JSON secrets', () => {
    const cfg = solanaConfigFromEnv(env);
    expect(cfg.admin.publicKey.equals(admin.publicKey)).toBe(true);
    expect(cfg.resolver.publicKey.equals(resolver.publicKey)).toBe(true);
    expect(() => keypairFromSecret('abc')).toThrow(/64 bytes/);
  });

  it('runs on a test network only (D18)', () => {
    expect(() => solanaConfigFromEnv({ ...env, SOLANA_CLUSTER: 'mainnet-beta' })).toThrow(/test network/);
    expect(() => solanaConfigFromEnv({ ...env, SOLANA_RPC_URL: 'https://api.mainnet-beta.solana.com' })).toThrow(/mainnet/);
    expect(() => solanaConfigFromEnv({ ...env, SOLANA_PROGRAM_ID: '' })).toThrow(/SOLANA_PROGRAM_ID/);
  });
});
