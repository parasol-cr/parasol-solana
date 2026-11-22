'use client';
// The wallet now lives app-wide (components/wallet/WalletProvider.tsx): connecting it in the header signs in,
// and this page signs with the same address. Kept as a thin re-export for this page's imports.
import { useWallet as useAppWallet, type Wallet } from '../../../../components/wallet/WalletProvider';

export { TESTNET_PASSPHRASE, type Wallet, type WalletMode } from '../../../../components/wallet/WalletProvider';

/** `escrowAdapter` is decided once for the whole app by the layout; the argument is kept for callers. */
export function useWallet(_escrowAdapter?: string): Wallet {
  return useAppWallet();
}
