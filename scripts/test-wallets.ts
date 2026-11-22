// Ready-to-use test wallets for people trying the public test-network app (reviewers, testers): each one is
// funded by Friendbot, gets the test USDC trustline and swaps test XLM for test USDC on the testnet DEX.
// Prints each address and secret key to import into Varial ("Import wallet" → secret key), and writes them
// to test-wallets.local.txt (git-ignored by *.local*). TEST NETWORK ONLY (D18): these keys hold no real value.
// Run: node scripts/test-wallets.ts [count=4]
import { writeFileSync } from 'node:fs';
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, type xdr } from '@stellar/stellar-sdk';

const COUNT = Number(process.argv[2] ?? 4);
const horizon = new Horizon.Server(process.env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org');
const USDC = new Asset('USDC', process.env.USDC_ISSUER ?? 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

async function submit(kp: Keypair, op: xdr.Operation): Promise<void> {
  const account = await horizon.loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(60).build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}

const lines: string[] = [];
for (let i = 1; i <= COUNT; i++) {
  const kp = Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot failed: HTTP ${r.status}`);
  await submit(kp, Operation.changeTrust({ asset: USDC }));
  await submit(kp, Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '1000', destination: kp.publicKey(), destAsset: USDC, destMin: '1' }));
  const usdc = (await horizon.loadAccount(kp.publicKey())).balances.find((b) => 'asset_code' in b && b.asset_code === 'USDC')?.balance ?? '0';
  const line = `Wallet ${i}  address ${kp.publicKey()}  secret ${kp.secret()}  test USDC ${usdc}`;
  console.log(line);
  lines.push(line);
}
writeFileSync('test-wallets.local.txt', lines.join('\n') + '\n');
console.log('Saved to test-wallets.local.txt (git-ignored). Test network only.');
