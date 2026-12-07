'use client';
// Header sign-in: "Connect wallet" when signed out, the short address and "Disconnect" when signed in.
import Link from 'next/link';
import { useState } from 'react';
import { useWallet } from './WalletProvider';
import { TESTNET_NAME } from '../../lib/chain';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Statuses that need no attention; anything else (wrong network, a failed sign-in) is shown, not only announced. */
const QUIET = new Set(['Not connected.', 'Simulated wallet: enter the address to act as.', 'Simulated wallet (in-memory escrow only).', 'Signed in with Varial on Test Net.', 'Signed in with your Solana wallet on Devnet.', 'Signed in with Phantom on Solana Devnet.', 'Signed in with Solflare on Solana Devnet.', 'Simulated wallet (in-memory escrow only), using your Varial address.']);

/** Wallet status for screen readers (always) and on screen (problems only); a `title` tooltip alone reaches neither. */
function WalletStatus({ status }: { status: string }) {
  const problem = !QUIET.has(status);
  return (
    <span role="status" className={problem ? 'ps-wallet__status' : 'sr-only'}>
      {status}
    </span>
  );
}

export function WalletButton() {
  const wallet = useWallet();
  const [draft, setDraft] = useState('');
  const [manual, setManual] = useState(false);

  if (wallet.ready && wallet.address) {
    return (
      <div className="ps-wallet" title={wallet.status}>
        <span className="ps-wallet__addr">
          <span className="sr-only">Signed in as {wallet.address}</span>
          <span aria-hidden="true">{short(wallet.address)}</span>
        </span>
        <button suppressHydrationWarning type="button" className="ps-wallet__btn ps-wallet__btn--quiet" onClick={() => void wallet.disconnect()} disabled={wallet.busy}>
          Disconnect
        </button>
        <WalletStatus status={wallet.status} />
      </div>
    );
  }

  // With the in-memory escrow, fall back to acting as a typed address when Varial is not available.
  if (wallet.mode === 'dev' && manual) {
    return (
      <form
        className="ps-wallet"
        title={wallet.status}
        onSubmit={(e) => {
          e.preventDefault();
          wallet.setDevAddress(draft);
        }}
      >
        <label className="ps-wallet__dev">
          <span className="sr-only">Simulated wallet address</span>
          <input suppressHydrationWarning value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Act as G…" spellCheck={false} autoComplete="off" autoFocus />
        </label>
        <button suppressHydrationWarning type="submit" className="ps-wallet__btn">
          Sign in
        </button>
        <WalletStatus status={wallet.status} />
      </form>
    );
  }

  return (
    <div className="ps-wallet" title={wallet.status}>
      <button
        suppressHydrationWarning
        type="button"
        className="ps-wallet__btn"
        onClick={() => void wallet.connect().catch(() => setManual(wallet.mode === 'dev'))}
        disabled={wallet.busy}
      >
        {wallet.busy ? 'Connecting…' : 'Connect wallet'}
      </button>
      <span className="ps-wallet__hint">
        <Link href="/wallet" className="ps-wallet__new">
          New? Get a wallet
        </Link>
        <span className="ps-wallet__net">{TESTNET_NAME}</span>
      </span>
      <WalletStatus status={wallet.status} />
    </div>
  );
}
