// Escrow port (D8, D19, D21, D22, D27). Production adapter: Trustless Work V2 on Stellar (packages/escrow-tw);
// a Solana devnet adapter backed by our own program lives in packages/escrow-solana (D35).
// The in-memory adapter mirrors the same lifecycle for tests and offline runs.
//
// Who signs what (D27):
// - the Parasol admin key (server) creates escrows;
// - users sign funding in their own wallet: prepareFund → wallet signs → submitSigned;
// - the resolver key (server) releases to the receiver and opens disputes;
// - the arbiter signs resolutions in their own wallet: prepareResolve → wallet signs → submitSigned.
// Unsigned transactions expire within minutes (spike E0-S1): prepare them at the moment of signing.

export type EscrowId = string;

/** One escrow per backer share (bid, D19) or per request deposit (deposit, D21). */
export type EscrowSpec = {
  engagementId: string; // stable id Parasol uses to correlate, e.g. `bid:<bidId>` or `deposit:<requestId>`
  kind: 'bid' | 'deposit';
  receiver: string; // the backer (bid) or the buyer (deposit): default destination of a release
  amount: bigint; // USDC base units
  title: string;
  /** Other addresses a resolution may pay, besides the receiver (the buyer of a bid). Adapters that enforce recipients on chain use it (D35). */
  parties?: string[];
  /**
   * The arbiter of this escrow, when it is not the deployment's arbiter: only demo requests of the test view use
   * another, the demo arbiter (D36). Adapters that cannot honour it refuse the escrow.
   */
  arbiter?: string;
};

export type Distribution = { to: string; amount: bigint }; // gross; recipients pay the Trustless Work fee (D23)

export type EscrowStatus = 'created' | 'funded' | 'disputed' | 'released' | 'resolved';

export type EscrowState = EscrowSpec & {
  id: EscrowId;
  funded: bigint;
  status: EscrowStatus;
  evidenceRef?: string;
  payouts: Distribution[];
};

/** A transaction a person must sign in their own wallet. */
export type UnsignedTx = {
  escrowId: EscrowId;
  action: 'fund' | 'resolve';
  signer: string; // the address that must sign: the funder, or the arbiter
  xdr: string;
};

export interface EscrowPort {
  /** Server-signed by the admin key. Returns the escrow id (the Trustless Work contract id in production). */
  create(spec: EscrowSpec): Promise<EscrowId>;
  /** For the funder's wallet: fund the escrow with its full amount (D5). */
  prepareFund(id: EscrowId, from: string, amount: bigint): Promise<UnsignedTx>;
  /** For the arbiter's wallet: resolve an open dispute; distributions are gross and must sum to the balance. */
  prepareResolve(id: EscrowId, distributions: Distribution[]): Promise<UnsignedTx>;
  /** Submits a transaction the expected signer signed; returns the tx hash. */
  submitSigned(tx: UnsignedTx, signedXdr: string): Promise<string>;
  /** Server-signed by the resolver: mark, approve and release the whole balance to the receiver. Returns the tx hash. */
  releaseToReceiver(id: EscrowId, evidenceRef: string): Promise<string>;
  /** Server-signed by the resolver: open a dispute whose reason carries the evidence hash. Returns the tx hash. */
  openDispute(id: EscrowId, evidenceRef: string): Promise<string>;
  get(id: EscrowId): Promise<EscrowState>;
  /**
   * Optional, server-signed by the admin: registers more addresses a resolution may pay (the accepted backers of a
   * deposit), before its dispute opens. Only adapters that enforce recipients on chain implement it (D35).
   */
  addParties?(id: EscrowId, parties: string[]): Promise<string | undefined>;
}

/**
 * Trustless Work does not restrict resolution recipients on chain (spike E0-S1), so the service must
 * check them before preparing any resolution (SPEC §13). Throws on an unknown recipient or a bad sum.
 */
export function assertDistributions(distributions: Distribution[], balance: bigint, allowed: readonly string[]): void {
  if (distributions.length === 0) throw new Error('a resolution needs at least one recipient');
  for (const d of distributions) {
    if (d.amount <= 0n) throw new Error('every distribution must be positive');
    if (!allowed.includes(d.to)) throw new Error(`recipient ${d.to} is not a party to this protection`);
  }
  const sum = distributions.reduce((a, d) => a + d.amount, 0n);
  if (sum !== balance) throw new Error(`distributions sum ${sum} must equal the escrow balance ${balance}`);
}

const SIGNED = 'signed-by:';

export class InMemoryEscrow implements EscrowPort {
  private store = new Map<EscrowId, EscrowState>();
  private seq = 0;
  private txSeq = 0;
  /** Net amounts received by each address, after the simulated Trustless Work fee. */
  readonly balances = new Map<string, bigint>();

  /** `feeBps` simulates Trustless Work's fee on each payout (30 = 0.30 %); 0 keeps sums exact (SPEC test 13). */
  constructor(private readonly feeBps = 0, readonly arbiter = 'arbiter') {}

  /** Test helper standing in for a wallet signature. */
  static sign(tx: UnsignedTx, signer: string): string {
    return `${SIGNED}${signer}|${tx.xdr}`;
  }

  async create(spec: EscrowSpec): Promise<EscrowId> {
    if (spec.amount <= 0n) throw new Error('escrow amount must be positive');
    const id = `mem-${++this.seq}`;
    this.store.set(id, { ...spec, id, funded: 0n, status: 'created', payouts: [] });
    return id;
  }

  async prepareFund(id: EscrowId, from: string, amount: bigint): Promise<UnsignedTx> {
    const e = this.must(id);
    if (e.status !== 'created') throw new Error(`escrow ${id} is ${e.status}`);
    if (amount !== e.amount) throw new Error('fund the full amount in one transaction (D5)');
    return { escrowId: id, action: 'fund', signer: from, xdr: `fund|${id}|${from}|${amount}|${++this.txSeq}` };
  }

  async prepareResolve(id: EscrowId, distributions: Distribution[]): Promise<UnsignedTx> {
    const e = this.must(id);
    if (e.status !== 'disputed') throw new Error(`escrow ${id} is ${e.status}, not disputed`);
    const sum = distributions.reduce((a, d) => a + d.amount, 0n);
    if (sum !== e.funded) throw new Error('DistributionsMustEqualEscrowBalance');
    const encoded = distributions.map((d) => `${d.to}:${d.amount}`).join(',');
    return { escrowId: id, action: 'resolve', signer: this.arbiter, xdr: `resolve|${id}|${encoded}|${++this.txSeq}` };
  }

  async submitSigned(tx: UnsignedTx, signedXdr: string): Promise<string> {
    if (signedXdr !== InMemoryEscrow.sign(tx, tx.signer)) throw new Error('not signed by the expected signer');
    const e = this.must(tx.escrowId);
    if (tx.action === 'fund') {
      const amount = BigInt(tx.xdr.split('|')[3]!);
      if (e.status !== 'created') throw new Error(`escrow ${e.id} is ${e.status}`);
      e.funded = amount;
      e.status = 'funded';
    } else {
      if (e.status !== 'disputed') throw new Error(`escrow ${e.id} is ${e.status}, not disputed`);
      const distributions = tx.xdr.split('|')[2]!.split(',').map((p) => {
        const [to, amount] = p.split(':');
        return { to: to!, amount: BigInt(amount!) };
      });
      for (const d of distributions) this.pay(d.to, d.amount);
      e.payouts = distributions;
      e.funded = 0n;
      e.status = 'resolved';
    }
    return `memtx-${this.txSeq}`;
  }

  async releaseToReceiver(id: EscrowId, evidenceRef: string): Promise<string> {
    const e = this.must(id);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    this.pay(e.receiver, e.funded);
    e.payouts = [{ to: e.receiver, amount: e.funded }];
    e.funded = 0n;
    e.status = 'released';
    e.evidenceRef = evidenceRef;
    return `memtx-${++this.txSeq}`;
  }

  async openDispute(id: EscrowId, evidenceRef: string): Promise<string> {
    const e = this.must(id);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    e.status = 'disputed';
    e.evidenceRef = evidenceRef;
    return `memtx-${++this.txSeq}`;
  }

  async get(id: EscrowId): Promise<EscrowState> {
    const e = this.must(id);
    return { ...e, payouts: [...e.payouts] };
  }

  private pay(to: string, gross: bigint) {
    const net = gross - (gross * BigInt(this.feeBps)) / 10_000n;
    this.balances.set(to, (this.balances.get(to) ?? 0n) + net);
  }

  private must(id: EscrowId): EscrowState {
    const e = this.store.get(id);
    if (!e) throw new Error(`unknown escrow ${id}`);
    return e;
  }
}
