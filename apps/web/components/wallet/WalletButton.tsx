'use client';
// Header sign-in: "Connect wallet" when signed out, the short address and "Disconnect" when signed in.
import { useState } from 'react';
import { useWallet } from './WalletProvider';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function WalletButton() {
  const wallet = useWallet();
  const [draft, setDraft] = useState('');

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
      </form>
    );
  }

  return (
    <div className="ps-wallet" title={wallet.status}>
      <button type="button" className="ps-wallet__btn" onClick={() => void wallet.connect()} disabled={wallet.busy}>
        {wallet.busy ? 'Connecting…' : 'Connect wallet'}
      </button>
    </div>
  );
}
