// Reconcile chain movements with the core (E5-S1). Read-only: for each protection request it loads what the
// core says (clearing, outcome, challenges, escrows) from the database and the USDC transfers of its escrows
// from Horizon, then checks every escrow against the rules net of the 0.30 % Trustless Work fee (D23).
// Prints CLEAN or MISMATCH per request; exits 1 on any mismatch, 2 on a usage or read error.
//
//   corepack pnpm reconcile                 the three recorded testnet replays (scripts/e2e/*.state.json)
//   corepack pnpm reconcile 34 67 68        these request ids
//
// Database: DATABASE_URL (hosted Postgres) if set, else a temporary copy of PGLITE_DATA_DIR (the running app
// keeps the original open; the copy is deleted afterwards). Settings come from the environment, then
// .env.local and apps/web/.env.local. Test network only. Nothing secret is printed.
import { registerHooks } from 'node:module';

// Workspace sources import siblings without an extension (bundler style); resolve those to .ts on Node.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (e) {
      if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw e;
    }
  },
});

const { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } = await import('node:fs');
const { tmpdir } = await import('node:os');
const { dirname, join } = await import('node:path');
const { fileURLToPath } = await import('node:url');
const core = await import('../packages/core/src/reconcile.ts');
const db = await import('../packages/db/src/index.ts');

type Db = import('../packages/db/src/index.ts').Db;
type ReconcileCase = import('../packages/core/src/reconcile.ts').ReconcileCase;
type HorizonOperation = import('../packages/core/src/reconcile.ts').HorizonOperation;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readEnv = (p: string) => {
  const out: Record<string, string> = {};
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
};
const env: Record<string, string | undefined> = { ...readEnv(join(ROOT, '.env.local')), ...readEnv(join(ROOT, 'apps/web/.env.local')), ...process.env };

function fail(msg: string): never {
  console.error(`error: ${msg}`);
  process.exit(2);
}

if (env.STELLAR_NETWORK !== 'testnet') fail('refusing: STELLAR_NETWORK is not testnet');
const HORIZON = (env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org').replace(/\/$/, '');
const USDC = { code: 'USDC', issuer: env.USDC_ISSUER ?? 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' };

// ---------- which requests ----------

const args = process.argv.slice(2);
const named: { id: bigint; name: string }[] = [];
if (args.length > 0) {
  for (const a of args) {
    if (!/^\d+$/.test(a)) fail(`not a request id: ${a}`);
    named.push({ id: BigInt(a), name: `request ${a}` });
  }
} else {
  const dir = join(ROOT, 'scripts/e2e');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.state.json')).sort()) {
    const id = (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id?: string }).id;
    if (id && /^\d+$/.test(id)) named.push({ id: BigInt(id), name: `${f.replace('.state.json', '')} (request ${id})` });
  }
  if (named.length === 0) fail('no replay state files in scripts/e2e; pass request ids');
}

// ---------- the core's view ----------

async function openDb(): Promise<{ db: Db; close: () => Promise<void>; label: string }> {
  if (env.DATABASE_URL) {
    const { openPostgresDb } = await import('../packages/db/src/postgres.ts');
    const h = openPostgresDb(env.DATABASE_URL) as { db: Db; end?: () => Promise<void>; pool?: { end: () => Promise<void> } };
    return { db: h.db, close: async () => (h.end ? h.end() : h.pool?.end()), label: 'hosted Postgres (DATABASE_URL)' };
  }
  const src = env.PGLITE_DATA_DIR ?? join(ROOT, '.local-data/pglite');
  if (!existsSync(src)) fail(`no PGlite data at ${src}; set PGLITE_DATA_DIR or DATABASE_URL`);
  const tmp = mkdtempSync(join(tmpdir(), 'parasol-reconcile-'));
  const copy = join(tmp, 'pglite');
  cpSync(src, copy, { recursive: true });
  const { openPgliteDb } = await import('../packages/db/src/pglite.ts');
  const h = await openPgliteDb({ dataDir: copy });
  return {
    db: h.db,
    close: async () => {
      await h.client.close();
      rmSync(tmp, { recursive: true, force: true });
    },
    label: `copy of PGlite data (${src})`,
  };
}

async function loadCase(d: Db, id: bigint): Promise<ReconcileCase | undefined> {
  const request = await db.getRequest(d, id);
  if (!request) return undefined;
  const escrows = await db.listEscrows(d, id);
  const protection = await db.getProtection(d, id);
  const rec = await db.getClearingResult(d, id);
  const c: ReconcileCase = {
    requestId: id,
    buyer: request.buyer,
    termEnd: request.termEnd,
    escrows: escrows.map((e) => ({
      contractId: e.contractId,
      kind: e.kind,
      ...(e.bidId === undefined ? {} : { bidId: e.bidId }),
      funder: e.funder,
      amount: e.amount,
      status: e.status,
      ...(e.evidenceRef === undefined ? {} : { evidenceRef: e.evidenceRef }),
    })),
    disputes: (await db.listDisputes(d, id)).map((x) => ({ status: x.status })),
  };
  if (rec) {
    const inputs = rec.inputs as { deposit: string; feeBps: number; platform: string };
    const result = rec.result as { status: 'cleared' | 'unfilled'; price?: string; shares?: { backer: string; bidId: string; amount: string }[] };
    c.clearing = {
      status: result.status,
      price: BigInt(result.price ?? '0'),
      deposit: BigInt(inputs.deposit),
      feeBps: inputs.feeBps,
      platform: inputs.platform,
      shares: (result.shares ?? []).map((s) => ({ backer: s.backer, bidId: BigInt(s.bidId), amount: BigInt(s.amount) })),
    };
  }
  if (protection?.outcome) c.outcome = protection.outcome;
  return c;
}

// ---------- the chain's view ----------

async function accountOperations(account: string): Promise<HorizonOperation[]> {
  const out: HorizonOperation[] = [];
  let url: string | undefined = `${HORIZON}/accounts/${account}/operations?order=desc&limit=200`;
  for (let page = 0; url && page < 25; page++) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.status === 404) return out; // account not on this network
    if (!res.ok) throw new Error(`Horizon ${res.status} for account ${account}`);
    const body = (await res.json()) as { _embedded: { records: HorizonOperation[] }; _links: { next?: { href: string } } };
    const records = body._embedded.records;
    out.push(...records);
    url = records.length === 200 ? body._links.next?.href : undefined;
  }
  return out;
}

// ---------- run ----------

const handle = await openDb();
console.log(`core: ${handle.label}`);
console.log(`chain: ${HORIZON} (USDC ${USDC.issuer.slice(0, 4)}…${USDC.issuer.slice(-4)})`);
let mismatches = 0;
const opsCache = new Map<string, HorizonOperation[]>();
try {
  for (const { id, name } of named) {
    const c = await loadCase(handle.db, id);
    console.log('');
    if (!c) {
      console.log(`${name}: MISMATCH (not found in the core)`);
      mismatches++;
      continue;
    }
    const contracts = new Set(c.escrows.map((e) => e.contractId));
    const accounts = new Set([c.buyer, ...c.escrows.map((e) => e.funder), ...(c.clearing ? [c.clearing.platform] : [])].filter((a) => /^G[A-Z2-7]{55}$/.test(a)));
    const ops: HorizonOperation[] = [];
    for (const a of accounts) {
      if (!opsCache.has(a)) opsCache.set(a, await accountOperations(a));
      ops.push(...opsCache.get(a)!);
    }
    const report = core.reconcileCase(c, core.transfersFromHorizon(ops, contracts, USDC));
    mismatches += report.mismatches;
    for (const line of core.formatCase(report, name)) console.log(line);
  }
} finally {
  await handle.close();
}
console.log('');
console.log(mismatches === 0 ? 'RESULT: CLEAN' : `RESULT: ${mismatches} MISMATCH`);
process.exitCode = mismatches === 0 ? 0 : 1;
