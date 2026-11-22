'use client';
// Header sign-in: "Connect wallet" when signed out, the short address and "Disconnect" when signed in.
import { useState } from 'react';
import { useWallet } from './WalletProvider';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function WalletButton() {
  const wallet = useWallet();
  const [draft, setDraft] = useState('');
  const [manual, setManual] = useState(false);

  if (wallet.ready && wallet.address) {
    return (
      <div className="ps-wallet" title={wallet.status}>
        <span className="ps-wallet__addr" aria-label={`Signed in as ${wallet.address}`}>
          {short(wallet.address)}
        </span>
        <button type="button" className="ps-wallet__btn ps-wallet__btn--quiet" onClick={() => void wallet.disconnect()} disabled={wallet.busy}>
          Disconnect
        </button>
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
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Act as G…" spellCheck={false} autoComplete="off" autoFocus />
        </label>
        <button type="submit" className="ps-wallet__btn">
          Sign in
        </button>
      </form>
    );
  }

  return (
    <div className="ps-wallet" title={wallet.status}>
      <button
        type="button"
        className="ps-wallet__btn"
        onClick={() => void wallet.connect().catch(() => setManual(wallet.mode === 'dev'))}
        disabled={wallet.busy}
      >
        {wallet.busy ? 'Connecting…' : 'Connect wallet'}
      </button>
    </div>
  );
}
