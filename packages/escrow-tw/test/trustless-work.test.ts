import { describe, expect, it } from 'vitest';
import { Account, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { TrustlessWorkEscrow, fromHuman, toHuman, trustlessWorkConfigFromEnv, type TrustlessWorkConfig } from '../src';

const admin = Keypair.random();
const resolver = Keypair.random();
const arbiter = Keypair.random();
const platform = Keypair.random().publicKey();
const backer = Keypair.random();
const buyer = Keypair.random().publicKey();
const ISSUER = Keypair.random().publicKey();
const CID = 'CDUL6UT3BQIMJ4CUALW4S76B63Z5J2RPLBOFXNY3ZCVM5RJ75EGI5GJT';

function freshXdr(): string {
  return new TransactionBuilder(new Account(Keypair.random().publicKey(), '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.bumpSequence({ bumpTo: '2' }))
    .setTimeout(300)
    .build()
    .toXDR();
}

type Call = { method: string; path: string; body?: any; apiKey?: string };

type Chain = {
  amount: number;
  balance: number;
  released: boolean;
  isDisputed: boolean;
  resolved: boolean;
  reason: string;
  evidence: string;
};

function setup(chain: Partial<Chain> = {}) {
  const state: Chain = { amount: 10, balance: 0, released: false, isDisputed: false, resolved: false, reason: '', evidence: '', ...chain };
  const calls: Call[] = [];
  const signedSent: string[] = [];
  let txSeq = 0;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const path = url.replace('https://tw.test', '');
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: String(init.method), path, body, apiKey: (init.headers as Record<string, string>)['x-api-key'] });
    const ok = (json: unknown) => new Response(JSON.stringify(json), { status: 200 });
    if (init.method === 'GET' && path === `/escrow/single-release/v2/escrow-balances?addresses=${CID}`) {
      return ok([{ address: CID, balance: state.balance, decimals: 7 }]);
    }
    if (init.method === 'GET' && path === `/escrow/single-release/v2/${CID}`) {
      return ok({
        contractId: CID,
        engagementId: 'bid:b1',
        title: 'Bid b1',
        amount: state.amount,
        balance: 0, // stays 0 on testnet even when funded; the adapter reads escrow-balances
        released: state.released,
        roles: { receiver: backer.publicKey() },
        milestones: [{ description: 'x', status: '', evidence: state.evidence, approvals: { target: 1, approvalCount: 0, approvedBy: [] } }],
        dispute: { isDisputed: state.isDisputed, reason: state.reason, resolved: state.resolved },
      });
    }
    if (path === '/stellar/send-transaction') {
      signedSent.push(body.signedXdr);
      const isDeploy = calls.filter((c) => c.path !== '/stellar/send-transaction').at(-1)?.path.endsWith('/deploy');
      return ok({ txHash: `hash${++txSeq}`, ledger: 1, ...(isDeploy ? { contractId: CID } : {}) });
    }
    if (init.method === 'POST' && path.startsWith('/escrow/single-release/v2/')) return ok({ unsignedXdr: freshXdr() });
    return new Response(JSON.stringify({ title: 'Not Found' }), { status: 404 });
  }) as unknown as typeof fetch;
  const cfg: TrustlessWorkConfig = {
    baseUrl: 'https://tw.test/',
    apiKey: 'test-key',
    adminSecret: admin.secret(),
    resolverSecret: resolver.secret(),
    arbiter: arbiter.publicKey(),
    platform,
    usdcIssuer: ISSUER,
    networkPassphrase: Networks.TESTNET,
    fetch: fakeFetch,
  };
  const posts = () => calls.filter((c) => c.method === 'POST' && c.path !== '/stellar/send-transaction');
  return { tw: new TrustlessWorkEscrow(cfg), calls, posts, signedSent, state };
}

function signedBy(xdr: string, kp: Keypair): boolean {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  return tx.signatures.some((s) => kp.verify(tx.hash(), s.signature));
}

describe('units', () => {
  it('converts base units to human units exactly', () => {
    expect(toHuman(10_000_000n)).toBe(10);
    expect(toHuman(10_500_000n)).toBe(10.5);
    expect(toHuman(1n)).toBe(0.000001);
    expect(toHuman(123_456_789n)).toBe(123.456789);
    expect(fromHuman(9.97)).toBe(9_970_000n);
    expect(fromHuman('0.000001')).toBe(1n);
    expect(fromHuman(0)).toBe(0n);
    expect(fromHuman(0.000001)).toBe(1n);
    for (const u of [0n, 1n, 999_999n, 1_000_001n, 4_985_000n, 123_456_789_012n]) expect(fromHuman(toHuman(u))).toBe(u);
  });
  it('rejects excess precision and negatives', () => {
    expect(() => fromHuman('1.0000001')).toThrow();
    expect(() => fromHuman(-1)).toThrow();
    expect(() => toHuman(-1n)).toThrow();
  });
});

describe('TrustlessWorkEscrow', () => {
  it('create deploys with the spike body and signs with the admin key', async () => {
    const { tw, posts, signedSent, calls } = setup();
    const id = await tw.create({ engagementId: 'bid:b1', kind: 'bid', receiver: backer.publicKey(), amount: 10_000_000n, title: 'Bid b1' });
    expect(id).toBe(CID);
    expect(calls.every((c) => c.apiKey === 'test-key')).toBe(true);
    const [deploy] = posts();
    expect(deploy!.path).toBe('/escrow/single-release/v2/deploy');
    expect(deploy!.body).toEqual({
      signer: admin.publicKey(),
      engagementId: 'bid:b1',
      title: 'Bid b1',
      description: 'Parasol bid escrow bid:b1',
      roles: {
        approvers: [resolver.publicKey()],
        serviceProviders: [resolver.publicKey()],
        releaseSigners: [resolver.publicKey()],
        disputeResolvers: [arbiter.publicKey()],
        receiver: backer.publicKey(),
        platform,
        admin: admin.publicKey(),
      },
      amount: 10,
      platformFee: 0,
      trustline: { symbol: 'USDC', address: ISSUER },
      milestones: [{ description: 'Term ends; outcome posted with evidence', approvalsTarget: 1 }],
    });
    expect(signedSent).toHaveLength(1);
    expect(signedBy(signedSent[0]!, admin)).toBe(true);
  });

  it('create rejects a non-positive amount and a receiver that holds a Parasol role', async () => {
    const { tw } = setup();
    await expect(tw.create({ engagementId: 'bid:x', kind: 'bid', receiver: backer.publicKey(), amount: 0n, title: 'x' })).rejects.toThrow();
    await expect(tw.create({ engagementId: 'bid:x', kind: 'bid', receiver: arbiter.publicKey(), amount: 1n, title: 'x' })).rejects.toThrow();
  });

  it('refuses a config whose Parasol keys are not distinct', () => {
    expect(
      () =>
        new TrustlessWorkEscrow({
          baseUrl: 'x', apiKey: 'x', adminSecret: admin.secret(), resolverSecret: admin.secret(),
          arbiter: arbiter.publicKey(), platform, usdcIssuer: ISSUER, networkPassphrase: Networks.TESTNET,
        }),
    ).toThrow(/distinct/);
  });

  it('prepareFund returns the unsigned XDR for the funder; submitSigned posts it once signed', async () => {
    const { tw, posts, signedSent, state } = setup();
    const tx = await tw.prepareFund(CID, backer.publicKey(), 10_000_000n);
    expect(tx).toMatchObject({ escrowId: CID, action: 'fund', signer: backer.publicKey() });
    expect(posts()).toEqual([
      expect.objectContaining({ path: '/escrow/single-release/v2/fund', body: { contractId: CID, signer: backer.publicKey(), amount: 10 } }),
    ]);
    const signed = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET);
    signed.sign(backer);
    await expect(tw.submitSigned(tx, signed.toXDR())).resolves.toBe('hash1');
    expect(signedSent).toEqual([signed.toXDR()]);
    state.balance = 10;
    expect((await tw.get(CID)).status).toBe('funded');
  });

  it('prepareFund rejects a partial amount or an escrow already funded', async () => {
    await expect(setup().tw.prepareFund(CID, backer.publicKey(), 5_000_000n)).rejects.toThrow(/full amount/);
    await expect(setup({ balance: 10 }).tw.prepareFund(CID, backer.publicKey(), 10_000_000n)).rejects.toThrow(/funded/);
  });

  it('submitSigned rejects a wrong signer, an unsigned tx and a different transaction', async () => {
    const { tw, signedSent } = setup();
    const tx = await tw.prepareFund(CID, backer.publicKey(), 10_000_000n);
    const wrong = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET);
    wrong.sign(Keypair.random());
    await expect(tw.submitSigned(tx, wrong.toXDR())).rejects.toThrow(/expected signer/);
    await expect(tw.submitSigned(tx, tx.xdr)).rejects.toThrow(/expected signer/);
    const other = TransactionBuilder.fromXDR(freshXdr(), Networks.TESTNET);
    other.sign(backer);
    await expect(tw.submitSigned(tx, other.toXDR())).rejects.toThrow(/differs/);
    expect(signedSent).toHaveLength(0);
  });

  it('releaseToReceiver marks, approves and releases with the resolver key', async () => {
    const { tw, posts, signedSent, state } = setup({ balance: 10 });
    await expect(tw.releaseToReceiver(CID, 'sha256:abc')).resolves.toBe('hash3');
    const r = resolver.publicKey();
    expect(posts().map((c) => [c.path, c.body])).toEqual([
      ['/escrow/single-release/v2/change-milestone-status', { contractId: CID, serviceProvider: r, updates: [{ index: 0, newStatus: 'completed', newEvidence: 'sha256:abc' }] }],
      ['/escrow/single-release/v2/approve-milestones', { contractId: CID, approver: r, milestoneIndexes: [0] }],
      ['/escrow/single-release/v2/release-funds', { contractId: CID, releaseSigner: r }],
    ]);
    expect(signedSent.every((x) => signedBy(x, resolver))).toBe(true);
    Object.assign(state, { balance: 0, released: true, evidence: 'sha256:abc' });
    expect(await tw.get(CID)).toMatchObject({
      status: 'released', funded: 0n, evidenceRef: 'sha256:abc', payouts: [{ to: backer.publicKey(), amount: 10_000_000n }],
    });
  });

  it('releaseToReceiver and openDispute throw unless the escrow is funded', async () => {
    await expect(setup().tw.releaseToReceiver(CID, 'e')).rejects.toThrow(/created/);
    await expect(setup({ balance: 10, isDisputed: true }).tw.openDispute(CID, 'e')).rejects.toThrow(/disputed/);
  });

  it('openDispute posts the evidence hash as the reason, signed by the resolver', async () => {
    const { tw, posts, signedSent } = setup({ balance: 10 });
    await expect(tw.openDispute(CID, 'sha256:ev')).resolves.toBe('hash1');
    expect(posts()).toEqual([
      expect.objectContaining({ path: '/escrow/single-release/v2/dispute', body: { contractId: CID, signer: resolver.publicKey(), reason: 'sha256:ev' } }),
    ]);
    expect(signedBy(signedSent[0]!, resolver)).toBe(true);
  });

  it('prepareResolve builds gross distributions for the arbiter and records payouts after submit', async () => {
    const { tw, posts, state } = setup({ balance: 10, isDisputed: true, reason: 'sha256:ev' });
    const d = [
      { to: buyer, amount: 6_500_000n },
      { to: backer.publicKey(), amount: 3_500_000n },
    ];
    const tx = await tw.prepareResolve(CID, d);
    expect(tx).toMatchObject({ escrowId: CID, action: 'resolve', signer: arbiter.publicKey() });
    expect(posts()).toEqual([
      expect.objectContaining({
        path: '/escrow/single-release/v2/resolve-dispute',
        body: { contractId: CID, disputeResolver: arbiter.publicKey(), distributions: [{ address: buyer, amount: 6.5 }, { address: backer.publicKey(), amount: 3.5 }] },
      }),
    ]);
    const signed = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET);
    signed.sign(arbiter);
    await tw.submitSigned(tx, signed.toXDR());
    Object.assign(state, { balance: 0, resolved: true });
    expect(await tw.get(CID)).toMatchObject({ status: 'resolved', evidenceRef: 'sha256:ev', payouts: d });
  });

  it('prepareResolve rejects a sum that differs from the balance, and a non-disputed escrow', async () => {
    const { tw, posts } = setup({ balance: 10, isDisputed: true });
    await expect(tw.prepareResolve(CID, [{ to: buyer, amount: 9_000_000n }])).rejects.toThrow(/DistributionsMustEqualEscrowBalance/);
    await expect(tw.prepareResolve(CID, [{ to: buyer, amount: 11_000_000n }])).rejects.toThrow(/DistributionsMustEqualEscrowBalance/);
    await expect(tw.prepareResolve(CID, [])).rejects.toThrow();
    expect(posts()).toHaveLength(0);
    await expect(setup({ balance: 10 }).tw.prepareResolve(CID, [{ to: buyer, amount: 10_000_000n }])).rejects.toThrow(/not disputed/);
  });

  it('get maps the on-chain read to EscrowState', async () => {
    const { tw, calls } = setup();
    expect(await tw.get(CID)).toEqual({
      id: CID, engagementId: 'bid:b1', kind: 'bid', receiver: backer.publicKey(), amount: 10_000_000n, title: 'Bid b1',
      funded: 0n, status: 'created', payouts: [],
    });
    expect(calls.map((c) => [c.method, c.path])).toEqual([
      ['GET', `/escrow/single-release/v2/${CID}`],
      ['GET', `/escrow/single-release/v2/escrow-balances?addresses=${CID}`],
    ]);
  });

  it('surfaces API errors with status and detail', async () => {
    const { tw } = setup();
    await expect(tw.get('CUNKNOWN')).rejects.toThrow(/404 Not Found/);
  });
});

describe('trustlessWorkConfigFromEnv', () => {
  const env = {
    STELLAR_NETWORK: 'testnet', TW_BASE_URL: 'u', TW_API_KEY: 'k', ADMIN_SECRET: admin.secret(), RESOLVER_SECRET: resolver.secret(),
    ARBITER_ADDRESS: arbiter.publicKey(), PLATFORM_ADDRESS: platform, USDC_ISSUER: ISSUER,
  };
  it('reads the variables and pins the test network passphrase', () => {
    expect(trustlessWorkConfigFromEnv(env)).toMatchObject({ baseUrl: 'u', networkPassphrase: Networks.TESTNET, arbiter: arbiter.publicKey() });
  });
  it('refuses anything but testnet and reports missing variables', () => {
    expect(() => trustlessWorkConfigFromEnv({ ...env, STELLAR_NETWORK: 'public' })).toThrow(/test network/);
    expect(() => trustlessWorkConfigFromEnv({ ...env, TW_API_KEY: '' })).toThrow(/TW_API_KEY/);
  });
});
