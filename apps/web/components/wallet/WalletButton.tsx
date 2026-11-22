'use client';
// Header sign-in: "Connect wallet" when signed out, the short address and "Disconnect" when signed in.
import { useState } from 'react';
import { useWallet } from './WalletProvider';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Statuses that need no attention; anything else (wrong network, a failed sign-in) is shown, not only announced. */
const QUIET = new Set(['Not connected.', 'Simulated wallet: enter the address to act as.', 'Simulated wallet (in-memory escrow only).', 'Signed in with Varial on Test Net.']);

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

  if (wallet.ready && wallet.address) {
    return (
      <div className="ps-wallet" title={wallet.status}>
        <span className="ps-wallet__addr">
          <span className="sr-only">Signed in as {wallet.address}</span>
          <span aria-hidden="true">{short(wallet.address)}</span>
        </span>
        <button type="button" className="ps-wallet__btn ps-wallet__btn--quiet" onClick={() => void wallet.disconnect()} disabled={wallet.busy}>
          Disconnect
        </button>
        <WalletStatus status={wallet.status} />
      </div>
    );
  }

  if (wallet.mode === 'dev') {
    return (
      <form
        className="ps-wallet"
        onSubmit={(e) => {
          e.preventDefault();
          wallet.setDevAddress(draft);
        }}
      >
        <label className="ps-wallet__dev">
          <span className="sr-only">Simulated wallet address</span>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Act as G…" spellCheck={false} autoComplete="off" />
        </label>
        <button type="submit" className="ps-wallet__btn">
          Sign in
        </button>
        <WalletStatus status={wallet.status} />
      </form>
    );
  }

  return (
    <div className="ps-wallet" title={wallet.status}>
      <button type="button" className="ps-wallet__btn" onClick={() => void wallet.connect()} disabled={wallet.busy}>
        {wallet.busy ? 'Connecting…' : 'Connect wallet'}
      </button>
      <WalletStatus status={wallet.status} />
    </div>
  );
}
