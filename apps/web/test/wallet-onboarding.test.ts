// E10-S5: the test-funds transaction is the visitor's own, on the test network, and only adds USDC and swaps XLM.
import { Account, Keypair, Networks } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { POST, PUT } from '../app/api/wallet/test-funds/route';
import { buildTestFundsTx, submitTestFunds, SWAP_XLM, usdcAsset } from '../lib/wallet-onboarding';

const kp = Keypair.random();
const account = () => new Account(kp.publicKey(), '100');

describe('buildTestFundsTx', () => {
  it('adds the USDC trustline when missing, then swaps test XLM for test USDC, from the visitor on Test Net', () => {
    const tx = buildTestFundsTx(account(), false);
    expect(tx.source).toBe(kp.publicKey());
    expect(tx.networkPassphrase).toBe(Networks.TESTNET);
    expect(tx.operations.map((o) => o.type)).toEqual(['changeTrust', 'pathPaymentStrictSend']);
    const swap = tx.operations[1] as { sendAmount: string; destination: string; destAsset: { code: string; issuer: string } };
    expect(swap.sendAmount).toBe(Number(SWAP_XLM).toFixed(7));
    expect(swap.destination).toBe(kp.publicKey());
    expect(swap.destAsset).toMatchObject({ code: 'USDC', issuer: usdcAsset().getIssuer() });
    expect(tx.signatures).toHaveLength(0); // Parasol never signs it
  });

  it('skips the trustline when the wallet already has one', () => {
    expect(buildTestFundsTx(account(), true).operations.map((o) => o.type)).toEqual(['pathPaymentStrictSend']);
  });
});

describe('submitTestFunds checks before submitting', () => {
  it('refuses a transaction from another account, an unsigned one, or other operations', async () => {
    const other = Keypair.random();
    const tx = buildTestFundsTx(account(), false);
    await expect(submitTestFunds(other.publicKey(), tx.toXDR())).rejects.toThrow(/must come from your connected wallet/);
    await expect(submitTestFunds(kp.publicKey(), tx.toXDR())).rejects.toThrow(/not signed/);
    await expect(submitTestFunds(kp.publicKey(), 'not-xdr')).rejects.toThrow(/not readable/);
  });
});

describe('/api/wallet/test-funds', () => {
  it('answers 401 without a signed-in wallet', async () => {
    expect((await POST(new Request('http://localhost/api/wallet/test-funds', { method: 'POST' }))).status).toBe(401);
    expect((await PUT(new Request('http://localhost/api/wallet/test-funds', { method: 'PUT', body: '{}' }))).status).toBe(401);
  });
});
