// Solana devnet adapter for EscrowPort (D35), backed by the parasol_escrow program in solana/.
//
// Who signs (SPEC §2, D22, D27):
// - the admin key (server) creates escrows, registers extra parties, and pays every transaction fee, so
//   buyers, backers and the arbiter need no SOL, only test USDC;
// - the resolver key (server) releases to the receiver and opens disputes;
// - funding and resolutions are signed in the funder's / arbiter's own wallet: prepareFund / prepareResolve
//   return a transaction the admin has already signed as fee payer, base64-encoded in `UnsignedTx.xdr`
//   (the field name comes from Stellar); submitSigned checks the message is unchanged and every signature
//   is valid before sending it. Parasol never holds user keys or user funds.
//
// The escrow id is the escrow account's address: a PDA of ("escrow", admin, sha256(engagementId)), so a
// retried create finds the escrow it already made instead of making a second one.
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  type Commitment,
  type Connection,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { Distribution, EscrowId, EscrowPort, EscrowSpec, EscrowState, UnsignedTx } from '@parasol/core';
import {
  MAX_ID_LEN,
  MAX_PARTIES,
  MAX_TITLE_LEN,
  MAX_EVIDENCE_LEN,
  decodeEscrow,
  encodeAddParties,
  encodeCreate,
  encodeFund,
  encodeOpenDispute,
  encodeRelease,
  encodeResolve,
  sha256,
  truncateUtf8,
  type EscrowAccount,
} from './codec';

/** The parts of web3.js `Connection` the adapter uses; injectable for tests. */
export type SolanaRpc = Pick<Connection, 'getAccountInfo' | 'getLatestBlockhash' | 'sendRawTransaction' | 'confirmTransaction'>;

export type SolanaEscrowConfig = {
  rpc: SolanaRpc;
  programId: PublicKey;
  mint: PublicKey; // test USDC
  admin: Keypair;
  resolver: Keypair;
  arbiter: PublicKey; // signs resolutions in their own wallet (D22)
  /** Server-held arbiter for demo requests of the test view only (D36); escrows name it through `spec.arbiter`. */
  demoArbiter?: PublicKey;
  platform: PublicKey; // receives the protocol fee (D12); allowed in deposit resolutions
  commitment?: Commitment;
};

export class SolanaEscrow implements EscrowPort {
  private readonly commitment: Commitment;

  constructor(private readonly cfg: SolanaEscrowConfig) {
    this.commitment = cfg.commitment ?? 'confirmed';
    const keys = [cfg.admin.publicKey, cfg.resolver.publicKey, cfg.arbiter, cfg.platform, ...(cfg.demoArbiter ? [cfg.demoArbiter] : [])].map((k) => k.toBase58());
    if (new Set(keys).size !== keys.length) throw new Error('admin, resolver, arbiter, demo arbiter and platform must be distinct keys (SPEC §2)');
  }

  get arbiter(): string {
    return this.cfg.arbiter.toBase58();
  }

  /** The escrow address an engagement id maps to. */
  escrowAddress(engagementId: string): PublicKey {
    return PublicKey.findProgramAddressSync(
      [Buffer.from('escrow'), this.cfg.admin.publicKey.toBuffer(), sha256(engagementId)],
      this.cfg.programId,
    )[0];
  }

  vaultAddress(escrow: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from('vault'), escrow.toBuffer()], this.cfg.programId)[0];
  }

  async create(spec: EscrowSpec): Promise<EscrowId> {
    if (spec.amount <= 0n) throw new Error('escrow amount must be positive');
    if (Buffer.byteLength(spec.engagementId, 'utf8') > MAX_ID_LEN) throw new Error(`engagement id longer than ${MAX_ID_LEN} bytes`);
    const receiver = key(spec.receiver, 'receiver');
    if (this.roleKeys().some((k) => k.equals(receiver))) throw new Error('the receiver must be distinct from every Parasol key');
    const parties = this.partiesFor(spec, receiver);
    const arbiter = this.arbiterFor(spec);
    const escrow = this.escrowAddress(spec.engagementId);

    const existing = await this.read(escrow);
    if (existing) {
      // A retry after the chain moved: accept only the escrow this spec describes.
      if (existing.engagementId !== spec.engagementId || existing.amount !== spec.amount || !existing.receiver.equals(receiver) || !existing.arbiter.equals(arbiter)) {
        throw new Error(`escrow ${escrow.toBase58()} already exists with other terms`);
      }
      return escrow.toBase58();
    }

    const ix = new TransactionInstruction({
      programId: this.cfg.programId,
      keys: [
        { pubkey: this.cfg.admin.publicKey, isSigner: true, isWritable: true },
        { pubkey: escrow, isSigner: false, isWritable: true },
        { pubkey: this.cfg.mint, isSigner: false, isWritable: false },
        { pubkey: this.vaultAddress(escrow), isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: encodeCreate({
        engagementHash: sha256(spec.engagementId),
        engagementId: spec.engagementId,
        title: truncateUtf8(spec.title, MAX_TITLE_LEN),
        kind: spec.kind === 'bid' ? 0 : 1,
        amount: spec.amount,
        resolver: this.cfg.resolver.publicKey,
        arbiter,
        receiver,
        parties,
      }),
    });
    await this.sendServer([ix], [this.cfg.admin]);
    return escrow.toBase58();
  }

  async prepareFund(id: EscrowId, from: string, amount: bigint): Promise<UnsignedTx> {
    const escrow = key(id, 'escrow id');
    const e = await this.must(escrow);
    if (e.status !== 'created') throw new Error(`escrow ${id} is ${e.status}`);
    if (amount !== e.amount) throw new Error('fund the full amount in one transaction (D5)');
    const funder = key(from, 'funder');
    if (!funder.equals(e.receiver)) throw new Error('only the escrow receiver can fund it');
    const ix = new TransactionInstruction({
      programId: this.cfg.programId,
      keys: [
        { pubkey: funder, isSigner: true, isWritable: false },
        { pubkey: getAssociatedTokenAddressSync(e.mint, funder), isSigner: false, isWritable: true },
        { pubkey: escrow, isSigner: false, isWritable: true },
        { pubkey: e.vault, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: encodeFund(amount),
    });
    return { escrowId: id, action: 'fund', signer: from, xdr: await this.prepareForWallet([ix]) };
  }

  async prepareResolve(id: EscrowId, distributions: Distribution[]): Promise<UnsignedTx> {
    const escrow = key(id, 'escrow id');
    const e = await this.must(escrow);
    if (e.status !== 'disputed') throw new Error(`escrow ${id} is ${e.status}, not disputed`);
    if (distributions.length === 0) throw new Error('a resolution needs at least one recipient');
    if (distributions.length > MAX_PARTIES) throw new Error(`at most ${MAX_PARTIES} recipients in one resolution`);
    const sum = distributions.reduce((a, d) => a + d.amount, 0n);
    if (sum !== e.funded) throw new Error('DistributionsMustEqualEscrowBalance');
    const allowed = [e.receiver, ...e.parties];
    const ixs: TransactionInstruction[] = [];
    const recipients: PublicKey[] = [];
    for (const d of distributions) {
      const owner = key(d.to, 'recipient');
      if (!allowed.some((a) => a.equals(owner))) throw new Error(`recipient ${d.to} is not a party to this escrow`);
      const ata = getAssociatedTokenAddressSync(e.mint, owner);
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(this.cfg.admin.publicKey, ata, owner, e.mint));
      recipients.push(ata);
    }
    ixs.push(
      new TransactionInstruction({
        programId: this.cfg.programId,
        keys: [
          { pubkey: e.arbiter, isSigner: true, isWritable: false },
          { pubkey: escrow, isSigner: false, isWritable: true },
          { pubkey: e.vault, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          ...recipients.map((pubkey) => ({ pubkey, isSigner: false, isWritable: true })),
        ],
        data: encodeResolve(distributions.map((d) => d.amount)),
      }),
    );
    // The escrow's own arbiter signs: the deployment's, or the demo arbiter on a demo escrow (D36).
    return { escrowId: id, action: 'resolve', signer: e.arbiter.toBase58(), xdr: await this.prepareForWallet(ixs) };
  }

  async submitSigned(tx: UnsignedTx, signedXdr: string): Promise<string> {
    const prepared = Transaction.from(Buffer.from(tx.xdr, 'base64'));
    let signed: Transaction;
    try {
      signed = Transaction.from(Buffer.from(signedXdr, 'base64'));
    } catch {
      throw new Error('the signed transaction is not a valid Solana transaction');
    }
    if (!signed.serializeMessage().equals(prepared.serializeMessage())) throw new Error('the signed transaction differs from the one prepared');
    const signer = key(tx.signer, 'signer');
    const sig = signed.signatures.find((s) => s.publicKey.equals(signer));
    if (!sig?.signature) throw new Error('not signed by the expected signer');
    if (!signed.verifySignatures(true)) throw new Error('a signature on the transaction is invalid or missing');
    return this.sendRaw(signed);
  }

  async releaseToReceiver(id: EscrowId, evidenceRef: string): Promise<string> {
    checkEvidence(evidenceRef);
    const escrow = key(id, 'escrow id');
    const e = await this.must(escrow);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    const receiverAta = getAssociatedTokenAddressSync(e.mint, e.receiver);
    return this.sendServer(
      [
        createAssociatedTokenAccountIdempotentInstruction(this.cfg.admin.publicKey, receiverAta, e.receiver, e.mint),
        new TransactionInstruction({
          programId: this.cfg.programId,
          keys: [
            { pubkey: this.cfg.resolver.publicKey, isSigner: true, isWritable: false },
            { pubkey: escrow, isSigner: false, isWritable: true },
            { pubkey: e.vault, isSigner: false, isWritable: true },
            { pubkey: receiverAta, isSigner: false, isWritable: true },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          ],
          data: encodeRelease(evidenceRef),
        }),
      ],
      [this.cfg.admin, this.cfg.resolver],
    );
  }

  async openDispute(id: EscrowId, evidenceRef: string): Promise<string> {
    checkEvidence(evidenceRef);
    const escrow = key(id, 'escrow id');
    const e = await this.must(escrow);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    return this.sendServer(
      [
        new TransactionInstruction({
          programId: this.cfg.programId,
          keys: [
            { pubkey: this.cfg.resolver.publicKey, isSigner: true, isWritable: false },
            { pubkey: escrow, isSigner: false, isWritable: true },
          ],
          data: encodeOpenDispute(evidenceRef),
        }),
      ],
      [this.cfg.admin, this.cfg.resolver],
    );
  }

  /**
   * Registers the accepted backers on a deposit escrow before its split goes to the arbiter. The program
   * refuses once a dispute is open, so the party list the arbiter can pay is fixed before they act.
   * Returns undefined when every address is already a party.
   */
  async addParties(id: EscrowId, parties: string[]): Promise<string | undefined> {
    const escrow = key(id, 'escrow id');
    const e = await this.must(escrow);
    const known = [e.receiver, ...e.parties];
    const fresh = dedupe(parties.map((p) => key(p, 'party'))).filter((p) => !known.some((k) => k.equals(p)));
    if (fresh.length === 0) return undefined;
    if (e.status !== 'created' && e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}; its parties are frozen`);
    return this.sendServer(
      [
        new TransactionInstruction({
          programId: this.cfg.programId,
          keys: [
            { pubkey: this.cfg.admin.publicKey, isSigner: true, isWritable: false },
            { pubkey: escrow, isSigner: false, isWritable: true },
          ],
          data: encodeAddParties(fresh),
        }),
      ],
      [this.cfg.admin],
    );
  }

  async get(id: EscrowId): Promise<EscrowState> {
    const e = await this.must(key(id, 'escrow id'));
    return toState(id, e);
  }

  private partiesFor(spec: EscrowSpec, receiver: PublicKey): PublicKey[] {
    const extra = (spec.parties ?? []).map((p) => key(p, 'party'));
    // A deposit may always pay the protocol fee to the platform (D12).
    if (spec.kind === 'deposit') extra.push(this.cfg.platform);
    const out = dedupe(extra).filter((p) => !p.equals(receiver));
    const roles = this.roleKeys();
    if (out.some((p) => roles.some((r) => r.equals(p)))) throw new Error('a Parasol key cannot be a party to an escrow');
    if (out.length >= MAX_PARTIES) throw new Error(`at most ${MAX_PARTIES - 1} parties besides the receiver`);
    return out;
  }

  private roleKeys(): PublicKey[] {
    return [this.cfg.admin.publicKey, this.cfg.resolver.publicKey, this.cfg.arbiter, ...(this.cfg.demoArbiter ? [this.cfg.demoArbiter] : [])];
  }

  /** The deployment's arbiter, or the configured demo arbiter when the spec names it; any other key is refused. */
  private arbiterFor(spec: EscrowSpec): PublicKey {
    if (spec.arbiter === undefined || spec.arbiter === this.cfg.arbiter.toBase58()) return this.cfg.arbiter;
    if (this.cfg.demoArbiter && spec.arbiter === this.cfg.demoArbiter.toBase58()) return this.cfg.demoArbiter;
    throw new Error('an escrow can name only the deployment arbiter or the configured demo arbiter (D36)');
  }

  private async read(escrow: PublicKey): Promise<EscrowAccount | undefined> {
    const info = await this.cfg.rpc.getAccountInfo(escrow, this.commitment);
    if (!info) return undefined;
    if (!info.owner.equals(this.cfg.programId)) throw new Error(`account ${escrow.toBase58()} is not owned by the Parasol escrow program`);
    return decodeEscrow(Buffer.from(info.data));
  }

  private async must(escrow: PublicKey): Promise<EscrowAccount> {
    const e = await this.read(escrow);
    if (!e) throw new Error(`unknown escrow ${escrow.toBase58()}`);
    return e;
  }

  /** Builds a transaction the admin pays for and signs first; the wallet adds its own signature. */
  private async prepareForWallet(ixs: TransactionInstruction[]): Promise<string> {
    const { blockhash, lastValidBlockHeight } = await this.cfg.rpc.getLatestBlockhash(this.commitment);
    const tx = new Transaction({ feePayer: this.cfg.admin.publicKey, blockhash, lastValidBlockHeight });
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs);
    tx.partialSign(this.cfg.admin);
    return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
  }

  private async sendServer(ixs: TransactionInstruction[], signers: Keypair[]): Promise<string> {
    const { blockhash, lastValidBlockHeight } = await this.cfg.rpc.getLatestBlockhash(this.commitment);
    const tx = new Transaction({ feePayer: this.cfg.admin.publicKey, blockhash, lastValidBlockHeight });
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs);
    tx.sign(...signers);
    return this.sendRaw(tx);
  }

  private async sendRaw(tx: Transaction): Promise<string> {
    if (!tx.recentBlockhash || tx.lastValidBlockHeight === undefined) {
      // Deserialized transactions lose lastValidBlockHeight; fall back to the current window.
      const latest = await this.cfg.rpc.getLatestBlockhash(this.commitment);
      tx.lastValidBlockHeight = latest.lastValidBlockHeight;
    }
    let signature: string;
    try {
      signature = await this.cfg.rpc.sendRawTransaction(tx.serialize(), { preflightCommitment: this.commitment });
    } catch (err) {
      throw new Error(programError(err));
    }
    const res = await this.cfg.rpc.confirmTransaction(
      { signature, blockhash: tx.recentBlockhash!, lastValidBlockHeight: tx.lastValidBlockHeight! },
      this.commitment,
    );
    if (res.value.err) throw new Error(`transaction ${signature} failed: ${JSON.stringify(res.value.err)}`);
    return signature;
  }
}

export function toState(id: EscrowId, e: EscrowAccount): EscrowState {
  return {
    id,
    engagementId: e.engagementId,
    kind: e.kind,
    receiver: e.receiver.toBase58(),
    amount: e.amount,
    title: e.title,
    funded: e.funded,
    status: e.status,
    ...(e.evidence ? { evidenceRef: e.evidence } : {}),
    payouts: e.payouts.map((p) => ({ to: p.to.toBase58(), amount: p.amount })),
  };
}

function key(value: string, what: string): PublicKey {
  try {
    return new PublicKey(value);
  } catch {
    throw new Error(`${what} "${value}" is not a Solana address`);
  }
}

function dedupe(keys: PublicKey[]): PublicKey[] {
  const seen = new Set<string>();
  return keys.filter((k) => {
    const s = k.toBase58();
    if (seen.has(s)) return false;
    seen.add(s);
    return true;
  });
}

function checkEvidence(evidenceRef: string) {
  if (Buffer.byteLength(evidenceRef, 'utf8') > MAX_EVIDENCE_LEN) throw new Error(`evidence reference longer than ${MAX_EVIDENCE_LEN} bytes`);
}

/** Pulls the Anchor error message out of a failed preflight, when there is one. */
export function programError(err: unknown): string {
  const e = err as { message?: string; logs?: string[]; transactionLogs?: string[] };
  const logs = e.logs ?? e.transactionLogs ?? [];
  const line = logs.find((l) => l.includes('Error Message:'));
  if (line) return line.slice(line.indexOf('Error Message:') + 'Error Message:'.length).trim().replace(/\.$/, '');
  return e.message ?? String(err);
}
