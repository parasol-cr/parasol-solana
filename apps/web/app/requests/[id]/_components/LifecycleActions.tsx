'use client';
// Withdraw a bid before the auction ends (E3-S1) and cancel a request before the first bid (E3-S2).
// Kept in its own component so the request page only mounts it in the ticket. The server checks that the
// signed-in wallet is the backer or the buyer; these buttons only show where that is likely.
import { Button } from '../../../../components/Button';
import { Callout } from '../../../../components/Callout';
import { useLang } from '../../../../components/i18n/Language';
import { toSpanish } from '../../../../lib/i18n/translate';

type Props = {
  base: string; // `/api/requests/:id`
  status: 'open' | 'cleared' | 'unfilled' | 'cancelled';
  buyer: string;
  auctionOpen: boolean;
  cleared: boolean;
  bids: { id: string; backer: string }[]; // backer is anonymised by the server
  /** A deposit was really locked (in escrow now, or released since); false when it was never signed. */
  depositFunded: boolean;
  walletAddress: string;
  busy: boolean;
  run: (label: string, fn: () => Promise<string>) => Promise<void>;
};

/** Same shortening as the server's `anonymise`, so a wallet can recognise its own bids in the book. */
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

async function send<T>(url: string, method: 'POST' | 'DELETE'): Promise<T> {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? '' : undefined });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? `The server answered ${res.status}.`);
  return json;
}

const tx = (hash: string | null) => (hash ? ` (tx ${hash})` : '');

export function LifecycleActions({ base, status, buyer, auctionOpen, cleared, bids, depositFunded, walletAddress, busy, run }: Props) {
  // The browser's own confirm dialog is outside the page, so its text is translated here.
  const lang = useLang();
  const tr = (text: string) => (lang === 'es' ? toSpanish(text) : text);
  if (status === 'cancelled') {
    return (
      <Callout tone="info" title="Request cancelled.">
        {depositFunded
          ? 'The buyer cancelled this request before any bid; the deposit went back to the buyer.'
          : 'The buyer cancelled this request before any deposit was made. No funds moved.'}
      </Callout>
    );
  }
  if (!walletAddress) return null;

  const mine = auctionOpen ? bids.filter((b) => b.backer === short(walletAddress)) : [];
  const canCancel = status === 'open' && !cleared && walletAddress === buyer && bids.length === 0;
  if (mine.length === 0 && !canCancel) return null;

  function withdraw(bidId: string) {
    if (!window.confirm(tr(`Withdraw bid #${bidId}? Its escrow is released back to your wallet and the bid leaves the book.`))) return;
    void run('Withdrawing the bid', async () => {
      const res = await send<{ txHash: string | null }>(`${base}/bids/${bidId}`, 'DELETE');
      return `Bid #${bidId} withdrawn; its escrow was released to you${tx(res.txHash)}.`;
    });
  }

  function cancel() {
    if (!window.confirm(tr(depositFunded ? 'Cancel this request? Your deposit is released back to you and no one can bid any more.' : 'Cancel this request? No deposit was made, so no funds move.'))) return;
    void run('Cancelling the request', async () => {
      const res = await send<{ txHash: string | null }>(`${base}/cancel`, 'POST');
      return res.txHash ? `Request cancelled; the deposit was released to you${tx(res.txHash)}.` : 'Request cancelled. No deposit had been made, so no funds moved.';
    });
  }

  return (
    <div className="rq-form">
      {mine.map((b) => (
        <Button key={b.id} variant="secondary" onClick={() => withdraw(b.id)} disabled={busy}>
          Withdraw bid #{b.id}
        </Button>
      ))}
      {mine.length > 0 ? <p className="rq-small">You can withdraw until the auction ends; the escrow comes back whole.</p> : null}
      {canCancel ? (
        <>
          <Button variant="danger" onClick={cancel} disabled={busy}>
            Cancel request
          </Button>
          <p className="rq-small">{depositFunded ? 'Possible only before the first bid; the deposit comes back whole.' : 'You have not made a deposit, so cancelling moves no funds.'}</p>
        </>
      ) : null}
    </div>
  );
}
