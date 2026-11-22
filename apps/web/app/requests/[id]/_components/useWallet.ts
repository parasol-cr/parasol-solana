'use client';
// The connected wallet for signing escrow transactions (D8, D16, D27). Parasol never sees a key.
// - Trustless Work adapter: Varial (formerly Freighter) on Test Net, as proven in spike E0-S2.
// - In-memory adapter (dev and tests): a dev signer that stands in for a wallet with InMemoryEscrow.sign;
//   its "signature" only means something to the in-memory escrow.
import { useCallback, useState } from 'react';
import { getAddress, getNetworkDetails, requestAccess, signTransaction } from '@stellar/varial-sdk';
import { InMemoryEscrow, type UnsignedTx } from '@parasol/core';

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

export type WalletMode = 'varial' | 'dev';

export type Wallet = {
  mode: WalletMode;
  address: string;
  ready: boolean;
  status: string;
  connect: () => Promise<void>;
  /** Dev signer only: act as any address. */
  setDevAddress: (address: string) => void;
  /** Signs the transaction exactly as built; the caller must have prepared it a moment ago. */
  sign: (tx: UnsignedTx) => Promise<string>;
};

const G_ADDRESS = /^G[A-Z2-7]{55}$/;

export function useWallet(escrowAdapter: string): Wallet {
  const mode: WalletMode = escrowAdapter === 'memory' ? 'dev' : 'varial';
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState(mode === 'dev' ? 'Dev signer: enter the address to act as.' : 'Not connected.');
  const [ready, setReady] = useState(false);

  const connect = useCallback(async () => {
    if (mode === 'dev') return;
    try {
      const access = await requestAccess();
      if (access.error) throw new Error(String(access.error.message ?? access.error));
      const { address: a } = await getAddress();
      const net = await getNetworkDetails();
      setAddress(a);
      if (net.networkPassphrase !== TESTNET_PASSPHRASE) {
        setReady(false);
        setStatus(`Varial is on "${net.network}". Switch it to Test Net.`);
      } else {
        setReady(true);
        setStatus('Connected on Test Net.');
      }
    } catch (e) {
      setReady(false);
      setStatus(`Could not connect: ${(e as Error).message}. Is Varial installed and unlocked?`);
    }
  }, [mode]);

  const setDevAddress = useCallback(
    (a: string) => {
      if (mode !== 'dev') return;
      const v = a.trim();
      setAddress(v);
      const ok = G_ADDRESS.test(v);
      setReady(ok);
      setStatus(ok ? 'Dev signer ready (in-memory escrow only).' : 'Enter a G… address (56 characters).');
    },
    [mode],
  );

  const sign = useCallback(
    async (tx: UnsignedTx): Promise<string> => {
      if (!ready) throw new Error('Connect a wallet first.');
      if (tx.signer !== address) throw new Error(`This transaction must be signed by ${tx.signer}, not ${address}.`);
      if (mode === 'dev') return InMemoryEscrow.sign(tx, address);
      const signed = await signTransaction(tx.xdr, { networkPassphrase: TESTNET_PASSPHRASE, address });
      if (signed.error) throw new Error(String(signed.error.message ?? signed.error));
      return signed.signedTxXdr;
    },
    [address, mode, ready],
  );

  return { mode, address, ready, status, connect, setDevAddress, sign };
}
