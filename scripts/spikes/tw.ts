// Spike E0-S1: answer the Trustless Work V2 unknowns on the test network (docs/BACKLOG.md).
// Uses the keys from scripts/spikes/testnet-keys.ts (.env.local). Server-side roles sign here; the
// arbiter's resolution XDR is written out for the person holding that key to sign (spike E0-S2).
// Run: node scripts/spikes/tw.ts <release|dispute|c-role|submit-signed <file>>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Asset, Horizon, Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const STATE_PATH = join(ROOT, 'scripts/spikes/tw-state.json');

const env: Record<string, string> = {};
for (const line of readFileSync(join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) env[m[1]!] = m[2]!.trim();
}
if (env.STELLAR_NETWORK !== 'testnet') throw new Error('refusing to run: STELLAR_NETWORK must be testnet');

const TW = env.TW_BASE_URL!;
const horizon = new Horizon.Server(env.STELLAR_HORIZON_URL!);
const kp = (name: string) => Keypair.fromSecret(env[`${name}_SECRET`]!);
const addr = (name: string) => env[`${name}_ADDRESS`]!;
const USDC_ISSUER = env.USDC_ISSUER!;

type State = Record<string, unknown>;
const state: State = existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, 'utf8')) : {};
const save = () => writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');

async function api(path: string, body: unknown): Promise<any> {
  const res = await fetch(TW + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.TW_API_KEY! },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}

/** Build through Trustless Work, sign locally with a server key, submit through Trustless Work. */
async function run(path: string, body: unknown, signer: Keypair): Promise<any> {
  const built = await api(path, body);
  const tx = TransactionBuilder.fromXDR(built.unsignedXdr, Networks.TESTNET);
  tx.sign(signer);
  const sent = await api('/stellar/send-transaction', { signedXdr: tx.toXDR() });
  console.log(`  ${path} → tx ${sent.txHash}${sent.contractId ? ` contract ${sent.contractId}` : ''}${sent.code ? ` (${sent.code})` : ''}`);
  return { ...built, ...sent };
}

async function usdc(address: string): Promise<string> {
  const a = await horizon.loadAccount(address);
  return a.balances.find((b) => 'asset_code' in b && b.asset_code === 'USDC' && b.asset_issuer === USDC_ISSUER)?.balance ?? '0';
}

function roles(receiver: string) {
  return {
    approvers: [addr('RESOLVER')],
    serviceProviders: [addr('RESOLVER')],
    releaseSigners: [addr('RESOLVER')],
    disputeResolvers: [env.ARBITER_ADDRESS!],
    receiver,
    platform: env.PLATFORM_ADDRESS!,
    admin: addr('ADMIN'),
  };
}

async function deployAndFund(label: string, receiverRole: string, amount: number): Promise<string> {
  console.log(`deploy ${label}`);
  const deployed = await run('/escrow/single-release/v2/deploy', {
    signer: addr('ADMIN'),
    engagementId: `parasol-spike-${label}-${Date.now()}`,
    title: `Parasol spike ${label}`,
    description: 'Spike E0-S1: one bid escrow per backer share (D19), five distinct keys (D22).',
    roles: roles(addr(receiverRole)),
    amount,
    platformFee: 0,
    trustline: { symbol: 'USDC', address: USDC_ISSUER },
    milestones: [{ description: 'Term ends; outcome posted with evidence', approvalsTarget: 1 }],
  }, kp('ADMIN'));
  const contractId: string = deployed.contractId ?? deployed.escrow?.contractId;
  if (!contractId) throw new Error('no contractId returned (indexer lag?) ' + JSON.stringify(deployed));
  console.log(`fund ${label} with ${amount} USDC from ${receiverRole}`);
  await run('/escrow/single-release/v2/fund', { contractId, signer: addr(receiverRole), amount }, kp(receiverRole));
  return contractId;
}

const step = process.argv[2];

if (step === 'release') {
  // Q: five distinct keys accepted? release pays the receiver? what fee is taken?
  const before = await usdc(addr('BACKER1_TEST'));
  const contractId = await deployAndFund('release', 'BACKER1_TEST', 10);
  const afterFund = await usdc(addr('BACKER1_TEST'));
  console.log('mark milestone done, approve, release');
  await run('/escrow/single-release/v2/change-milestone-status', {
    contractId, serviceProvider: addr('RESOLVER'),
    updates: [{ index: 0, newStatus: 'completed', newEvidence: 'spike: not triggered at term end' }],
  }, kp('RESOLVER'));
  await run('/escrow/single-release/v2/approve-milestones', { contractId, approver: addr('RESOLVER'), milestoneIndexes: [0] }, kp('RESOLVER'));
  await run('/escrow/single-release/v2/release-funds', { contractId, releaseSigner: addr('RESOLVER') }, kp('RESOLVER'));
  const after = await usdc(addr('BACKER1_TEST'));
  state.release = { contractId, backerUsdc: { before, afterFund, afterRelease: after }, returned: (Number(after) - Number(afterFund)).toFixed(7) };
  save();
  console.log(JSON.stringify(state.release, null, 2));
} else if (step === 'dispute') {
  // Q: can the resolver open a dispute? does a resolution pay 3 addresses incl. ones with no role? gross or net?
  const contractId = await deployAndFund('dispute', 'BACKER2_TEST', 10);
  console.log('resolver opens dispute');
  await run('/escrow/single-release/v2/dispute', {
    contractId, signer: addr('RESOLVER'), reason: 'spike: outcome triggered; evidence sha256 0000 (test)',
  }, kp('RESOLVER'));
  const distributions = [
    { address: addr('BUYER_TEST'), amount: 5 }, // holds no role in this escrow
    { address: addr('BACKER2_TEST'), amount: 4 }, // receiver
    { address: addr('BACKER1_TEST'), amount: 1 }, // holds no role in this escrow
  ];
  let built: any;
  try {
    built = await api('/escrow/single-release/v2/resolve-dispute', { contractId, disputeResolver: env.ARBITER_ADDRESS, distributions });
  } catch (e) {
    state.dispute = { contractId, resolveBuildError: String(e) };
    save();
    throw e;
  }
  const out = join(ROOT, 'scripts/spikes/arbiter-resolve.xdr.txt');
  writeFileSync(out, built.unsignedXdr + '\n');
  state.dispute = {
    contractId, distributions,
    balancesBefore: {
      buyer: await usdc(addr('BUYER_TEST')), backer2: await usdc(addr('BACKER2_TEST')), backer1: await usdc(addr('BACKER1_TEST')),
    },
    unsignedXdrFile: 'scripts/spikes/arbiter-resolve.xdr.txt',
  };
  save();
  console.log(`resolution built for the arbiter; unsigned XDR in ${out}. The arbiter signs it in their wallet (E0-S2).`);
} else if (step === 'c-role') {
  // Q: can a role be a Soroban contract address (C...)? Build only, never submitted.
  const cAddress = new Asset('USDC', USDC_ISSUER).contractId(Networks.TESTNET);
  const r = roles(addr('BACKER1_TEST'));
  try {
    await api('/escrow/single-release/v2/deploy', {
      signer: addr('ADMIN'), engagementId: `parasol-spike-crole-${Date.now()}`, title: 'Parasol spike C role',
      description: 'build only', roles: { ...r, releaseSigners: [cAddress] }, amount: 1, platformFee: 0,
      trustline: { symbol: 'USDC', address: USDC_ISSUER }, milestones: [{ description: 'x' }],
    });
    state.cRole = { cAddress, accepted: true };
  } catch (e) {
    state.cRole = { cAddress, accepted: false, error: String(e).slice(0, 400) };
  }
  save();
  console.log(JSON.stringify(state.cRole, null, 2));
} else if (step === 'after') {
  // Record balances once the arbiter signed and submitted the resolution from the spike page (E0-S2).
  const d = state.dispute as any;
  d.balancesAfter = { buyer: await usdc(addr('BUYER_TEST')), backer2: await usdc(addr('BACKER2_TEST')), backer1: await usdc(addr('BACKER1_TEST')) };
  const delta = (k: 'buyer' | 'backer2' | 'backer1') => (Number(d.balancesAfter[k]) - Number(d.balancesBefore[k])).toFixed(7);
  d.received = { buyer: delta('buyer'), backer2: delta('backer2'), backer1: delta('backer1') };
  save();
  console.log(JSON.stringify(d, null, 2));
} else if (step === 'submit-signed') {
  const signedXdr = readFileSync(process.argv[3]!, 'utf8').trim();
  const sent = await api('/stellar/send-transaction', { signedXdr });
  const d = state.dispute as any;
  d.resolveTx = sent.txHash;
  d.balancesAfter = { buyer: await usdc(addr('BUYER_TEST')), backer2: await usdc(addr('BACKER2_TEST')), backer1: await usdc(addr('BACKER1_TEST')) };
  save();
  console.log(JSON.stringify(d, null, 2));
} else {
  console.error('usage: node scripts/spikes/tw.ts <release|dispute|c-role|submit-signed <file>>');
  process.exit(2);
}
