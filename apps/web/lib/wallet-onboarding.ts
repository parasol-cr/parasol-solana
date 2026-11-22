// Wallet onboarding (E10-S5): a new account gets test XLM from Friendbot, and one transaction the visitor signs in
// Varial adds the test USDC trustline (if missing) and swaps test XLM for test USDC on the testnet DEX. Parasol never
// sees a secret key: it only builds the unsigned transaction and, after the visitor signs it, submits it to Horizon.
// TEST NETWORK ONLY (D18).
import { Asset, BASE_FEE, Horizon, Networks, Operation, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';

const HORIZON_URL = () => process.env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const DEFAULT_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
/** Test XLM swapped for test USDC (Friendbot funds 10,000). */
export const SWAP_XLM = '1000';

export const usdcAsset = () => new Asset('USDC', process.env.USDC_ISSUER ?? DEFAULT_USDC_ISSUER);

export function assertTestnet(): void {
  if ((process.env.STELLAR_NETWORK ?? 'testnet') !== 'testnet') throw new Error('Test funds are only available on the Stellar test network.');
}

export type Balances = { xlm: string; usdc: string | null };

type AccountLike = { accountId(): string; sequenceNumber(): string; incrementSequenceNumber(): void; balances?: Horizon.HorizonApi.BalanceLine[] };

function balancesOf(lines: readonly Horizon.HorizonApi.BalanceLine[] | undefined): Balances {
  const usdc = usdcAsset();
  let xlm = '0';
  let usdcBal: string | null = null;
  for (const b of lines ?? []) {
    if (b.asset_type === 'native') xlm = b.balance;
    else if ('asset_code' in b && b.asset_code === usdc.getCode() && b.asset_issuer === usdc.getIssuer()) usdcBal = b.balance;
  }
  return { xlm, usdc: usdcBal };
}

/**
 * The one transaction the visitor signs: a USDC trustline when missing, then a strict-send swap of test XLM for test
 * USDC. Pure, so it can be tested without the network.
 */
export function buildTestFundsTx(account: AccountLike, hasTrustline: boolean): Transaction {
  const usdc = usdcAsset();
  const b = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  if (!hasTrustline) b.addOperation(Operation.changeTrust({ asset: usdc }));
  b.addOperation(
    Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: SWAP_XLM, destination: account.accountId(), destAsset: usdc, destMin: '1' }),
  );
  return b.setTimeout(300).build();
}

export type Prepared = { xdr: string; funded: boolean; balances: Balances; steps: string[] };

/** Funds the account with Friendbot when it does not exist yet, then returns the unsigned transaction. */
export async function prepareTestFunds(address: string, fetchImpl: typeof fetch = fetch): Promise<Prepared> {
  assertTestnet();
  const horizon = new Horizon.Server(HORIZON_URL());
  let funded = false;
  let account: Horizon.AccountResponse;
  try {
    account = await horizon.loadAccount(address);
  } catch {
    const r = await fetchImpl(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(address)}`);
    if (!r.ok) throw new Error(`Friendbot could not fund the account (HTTP ${r.status}). Try again in a minute.`);
    funded = true;
    account = await horizon.loadAccount(address);
  }
  const balances = balancesOf(account.balances);
  const tx = buildTestFundsTx(account, balances.usdc !== null);
  const steps = [...(funded ? ['Test XLM from Friendbot'] : []), ...(balances.usdc === null ? ['Test USDC trustline'] : []), `Swap ${SWAP_XLM} test XLM for test USDC`];
  return { xdr: tx.toXDR(), funded, balances, steps };
}

/** Submits the visitor's signed transaction after checking it is theirs and on the test network. */
export async function submitTestFunds(address: string, signedXdr: string): Promise<{ hash: string; balances: Balances }> {
  assertTestnet();
  let tx: Transaction;
  try {
    tx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET) as Transaction;
  } catch {
    throw new Error('The signed transaction is not readable.');
  }
  if (tx.source !== address) throw new Error('The transaction must come from your connected wallet.');
  const allowed = new Set(['changeTrust', 'pathPaymentStrictSend']);
  if (tx.operations.length === 0 || tx.operations.some((op) => !allowed.has(op.type))) throw new Error('This is not a test-funds transaction.');
  if (tx.signatures.length === 0) throw new Error('The transaction is not signed.');
  const horizon = new Horizon.Server(HORIZON_URL());
  const res = await horizon.submitTransaction(tx);
  const account = await horizon.loadAccount(address);
  return { hash: res.hash, balances: balancesOf(account.balances) };
}
