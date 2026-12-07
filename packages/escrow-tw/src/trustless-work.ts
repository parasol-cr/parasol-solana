// Trustless Work V2 single-release adapter for EscrowPort (D8, D19, D21, D22, D23, D27).
// Calls mirror the testnet spike (scripts/spikes/tw.ts, docs/spikes/trustless-work.md).
//
// Who signs (SPEC §2): admin deploys; the resolver (serviceProvider + approver + releaseSigner) marks,
// approves, releases and opens disputes; both sign here, server-side. Funding and resolutions are signed
// in the funder's / arbiter's own wallet: prepareFund / prepareResolve return the unsigned XDR and
// submitSigned posts it once signed. Parasol never holds user keys or user funds.
//
// Reads: `get` uses two on-chain read endpoints (both current, unlike the indexer-fed /escrows read model):
// GET /escrow/single-release/v2/{contractId} (get_escrow: roles, milestones, dispute and released flags)
// and GET /escrow/single-release/v2/escrow-balances (the escrow's USDC balance). The `balance` field of the
// first one stayed 0 after a confirmed funding on testnet (2026-11-21), so it is not used. Payout
// amounts are not part of that response; they come from what this instance submitted, and otherwise
// are derived (a release pays the whole amount to the receiver; an untracked resolution reports none).
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import type {
  Distribution,
  EscrowId,
  EscrowPort,
  EscrowSpec,
  EscrowState,
  EscrowStatus,
  UnsignedTx,
} from '@parasol/core';
import { fromHuman, toHuman } from './units';

export type TrustlessWorkConfig = {
  baseUrl: string; // e.g. https://beta.api.trustlesswork.com (testnet)
  apiKey: string;
  adminSecret: string;
  resolverSecret: string;
  arbiter: string; // G… address; signs resolutions in their own wallet (D22)
  platform: string; // G… address; platform fee 0 (SPEC §2)
  usdcIssuer: string;
  networkPassphrase: string;
  fetch?: typeof fetch; // injectable for tests
};

const SR = '/escrow/single-release/v2';

/** Shape of GET /escrow/single-release/v2/{contractId} (fields we use). */
type TwEscrow = {
  contractId: string;
  engagementId: string;
  title: string;
  amount: number;
  released: boolean;
  roles: { receiver: string };
  milestones: { status: string; evidence: string }[];
  dispute: { isDisputed: boolean; reason: string; resolved: boolean };
};

type Tracked = { kind?: EscrowSpec['kind']; payouts?: Distribution[] };

export class TrustlessWorkEscrow implements EscrowPort {
  private readonly admin: Keypair;
  private readonly resolver: Keypair;
  private readonly http: typeof fetch;
  private readonly tracked = new Map<EscrowId, Tracked>();
  /** Distributions of resolutions we prepared, keyed by unsigned XDR, so payouts are known after submit. */
  private readonly pendingResolutions = new Map<string, Distribution[]>();

  constructor(private readonly cfg: TrustlessWorkConfig) {
    this.admin = Keypair.fromSecret(cfg.adminSecret);
    this.resolver = Keypair.fromSecret(cfg.resolverSecret);
    this.http = cfg.fetch ?? fetch;
    const keys = [this.admin.publicKey(), this.resolver.publicKey(), cfg.arbiter, cfg.platform];
    if (new Set(keys).size !== keys.length) throw new Error('admin, resolver, arbiter and platform must be distinct keys (SPEC §2)');
  }

  get arbiter(): string {
    return this.cfg.arbiter;
  }

  async create(spec: EscrowSpec): Promise<EscrowId> {
    if (spec.amount <= 0n) throw new Error('escrow amount must be positive');
    if (spec.arbiter !== undefined && spec.arbiter !== this.cfg.arbiter) throw new Error('this adapter supports only the deployment arbiter (D36)');
    if (this.roleKeys().includes(spec.receiver)) throw new Error('the receiver must be distinct from every Parasol key');
    const out = await this.run(
      `${SR}/deploy`,
      {
        signer: this.admin.publicKey(),
        engagementId: spec.engagementId,
        title: spec.title,
        description: `Parasol ${spec.kind} escrow ${spec.engagementId}`,
        roles: this.roles(spec.receiver),
        amount: toHuman(spec.amount),
        platformFee: 0,
        trustline: { symbol: 'USDC', address: this.cfg.usdcIssuer },
        milestones: [{ description: 'Term ends; outcome posted with evidence', approvalsTarget: 1 }],
      },
      this.admin,
    );
    const contractId = out.contractId ?? out.escrow?.contractId;
    if (typeof contractId !== 'string' || !contractId) throw new Error(`deploy returned no contractId: ${JSON.stringify(out)}`);
    this.tracked.set(contractId, { kind: spec.kind });
    return contractId;
  }

  async prepareFund(id: EscrowId, from: string, amount: bigint): Promise<UnsignedTx> {
    const e = await this.get(id);
    if (e.status !== 'created') throw new Error(`escrow ${id} is ${e.status}`);
    if (amount !== e.amount) throw new Error('fund the full amount in one transaction (D5)');
    const built = await this.api('POST', `${SR}/fund`, { contractId: id, signer: from, amount: toHuman(amount) });
    return { escrowId: id, action: 'fund', signer: from, xdr: unsignedXdr(built) };
  }

  async prepareResolve(id: EscrowId, distributions: Distribution[]): Promise<UnsignedTx> {
    const e = await this.get(id);
    if (e.status !== 'disputed') throw new Error(`escrow ${id} is ${e.status}, not disputed`);
    if (distributions.length === 0) throw new Error('a resolution needs at least one recipient');
    for (const d of distributions) if (d.amount <= 0n) throw new Error('every distribution must be positive');
    const sum = distributions.reduce((a, d) => a + d.amount, 0n);
    if (sum !== e.funded) throw new Error(`DistributionsMustEqualEscrowBalance: ${sum} ≠ ${e.funded}`);
    const built = await this.api('POST', `${SR}/resolve-dispute`, {
      contractId: id,
      disputeResolver: this.cfg.arbiter,
      distributions: distributions.map((d) => ({ address: d.to, amount: toHuman(d.amount) })),
    });
    const xdr = unsignedXdr(built);
    this.pendingResolutions.set(xdr, distributions.map((d) => ({ ...d })));
    return { escrowId: id, action: 'resolve', signer: this.cfg.arbiter, xdr };
  }

  async submitSigned(tx: UnsignedTx, signedXdr: string): Promise<string> {
    const unsigned = TransactionBuilder.fromXDR(tx.xdr, this.cfg.networkPassphrase);
    const signed = TransactionBuilder.fromXDR(signedXdr, this.cfg.networkPassphrase);
    if (!sameBytes(signed.hash(), unsigned.hash())) throw new Error('signed transaction differs from the prepared one');
    const signer = Keypair.fromPublicKey(tx.signer);
    const ok = signed.signatures.some(
      (s) => sameBytes(s.hint.toBytes(), signer.signatureHint()) && signer.verify(signed.hash(), s.signature),
    );
    if (!ok) throw new Error('not signed by the expected signer');
    const sent = await this.api('POST', '/stellar/send-transaction', { signedXdr });
    if (tx.action === 'resolve') {
      const payouts = this.pendingResolutions.get(tx.xdr);
      this.pendingResolutions.delete(tx.xdr);
      if (payouts) this.track(tx.escrowId).payouts = payouts;
    }
    return txHash(sent);
  }

  async releaseToReceiver(id: EscrowId, evidenceRef: string): Promise<string> {
    const e = await this.get(id);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    const r = this.resolver.publicKey();
    await this.run(
      `${SR}/change-milestone-status`,
      { contractId: id, serviceProvider: r, updates: [{ index: 0, newStatus: 'completed', newEvidence: evidenceRef }] },
      this.resolver,
    );
    await this.run(`${SR}/approve-milestones`, { contractId: id, approver: r, milestoneIndexes: [0] }, this.resolver);
    const sent = await this.run(`${SR}/release-funds`, { contractId: id, releaseSigner: r }, this.resolver);
    this.track(id).payouts = [{ to: e.receiver, amount: e.funded }];
    return txHash(sent);
  }

  async openDispute(id: EscrowId, evidenceRef: string): Promise<string> {
    const e = await this.get(id);
    if (e.status !== 'funded') throw new Error(`escrow ${id} is ${e.status}`);
    const sent = await this.run(`${SR}/dispute`, { contractId: id, signer: this.resolver.publicKey(), reason: evidenceRef }, this.resolver);
    return txHash(sent);
  }

  async get(id: EscrowId): Promise<EscrowState> {
    const enc = encodeURIComponent(id);
    const [raw, balances] = (await Promise.all([
      this.api('GET', `${SR}/${enc}`),
      this.api('GET', `${SR}/escrow-balances?addresses=${enc}`),
    ])) as [TwEscrow, { address: string; balance: number }[]];
    const bal = Array.isArray(balances) ? balances.find((b) => b.address === id) : undefined;
    if (!bal) throw new Error(`Trustless Work returned no balance for escrow ${id}`);
    const t = this.tracked.get(id);
    const amount = fromHuman(raw.amount);
    const funded = fromHuman(bal.balance);
    const status: EscrowStatus = raw.released
      ? 'released'
      : raw.dispute?.resolved
        ? 'resolved'
        : raw.dispute?.isDisputed
          ? 'disputed'
          : funded > 0n
            ? 'funded'
            : 'created';
    const evidence = raw.dispute?.reason || raw.milestones?.[0]?.evidence || undefined;
    const payouts =
      t?.payouts ?? (status === 'released' ? [{ to: raw.roles.receiver, amount }] : []);
    return {
      id,
      engagementId: raw.engagementId,
      kind: t?.kind ?? kindOf(raw.engagementId),
      receiver: raw.roles.receiver,
      amount,
      title: raw.title,
      funded,
      status,
      ...(evidence ? { evidenceRef: evidence } : {}),
      payouts: payouts.map((p) => ({ ...p })),
    };
  }

  // --- internals ---

  private roleKeys(): string[] {
    return [this.admin.publicKey(), this.resolver.publicKey(), this.cfg.arbiter, this.cfg.platform];
  }

  private roles(receiver: string) {
    const r = this.resolver.publicKey();
    return {
      approvers: [r],
      serviceProviders: [r],
      releaseSigners: [r],
      disputeResolvers: [this.cfg.arbiter],
      receiver,
      platform: this.cfg.platform,
      admin: this.admin.publicKey(),
    };
  }

  private track(id: EscrowId): Tracked {
    let t = this.tracked.get(id);
    if (!t) this.tracked.set(id, (t = {}));
    return t;
  }

  private async api(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
    const res = await this.http(this.cfg.baseUrl.replace(/\/$/, '') + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-api-key': this.cfg.apiKey },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = json?.detail ?? json?.title ?? json?.message ?? '';
      throw new Error(`Trustless Work ${method} ${path} → ${res.status} ${String(detail)}`.trim());
    }
    return json;
  }

  /** Build through Trustless Work, sign locally with a server key, submit through Trustless Work. */
  private async run(path: string, body: unknown, signer: Keypair): Promise<any> {
    const built = await this.api('POST', path, body);
    const tx = TransactionBuilder.fromXDR(unsignedXdr(built), this.cfg.networkPassphrase);
    tx.sign(signer);
    const sent = await this.api('POST', '/stellar/send-transaction', { signedXdr: tx.toXDR() });
    return { ...built, ...sent };
  }
}

function unsignedXdr(built: any): string {
  const xdr = built?.unsignedXdr;
  if (typeof xdr !== 'string' || !xdr) throw new Error('Trustless Work returned no unsignedXdr');
  return xdr;
}

function txHash(sent: any): string {
  const h = sent?.txHash;
  if (typeof h !== 'string' || !h) throw new Error('Trustless Work returned no txHash');
  return h;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

function kindOf(engagementId: string): EscrowSpec['kind'] {
  return engagementId.startsWith('deposit:') ? 'deposit' : 'bid';
}
