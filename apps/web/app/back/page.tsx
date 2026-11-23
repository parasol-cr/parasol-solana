import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { getViewMode } from '../../lib/view-mode-server';
import { BackList } from './BackList';
import '../wallet/wallet.css';
import './back.css';

export const metadata: Metadata = {
  title: 'Back a request · Parasol',
  description: 'How to back a protection on Parasol: choose a request, bid a yearly rate and lock your capital in your own escrow.',
};

export default async function BackPage() {
  const test = (await getViewMode()) === 'test';
  const steps: { title: string; body: ReactNode }[] = [
    {
      title: 'Connect a wallet with USDC',
      body: (
        <>
          <Link href="/wallet">{test ? 'Get a wallet and test USDC' : 'Get a wallet'}</Link>, then press Connect wallet. The buyer of a request
          cannot back it.
        </>
      ),
    },
    { title: 'Choose an open request', body: 'Read its question, data source and basis risk: they decide whether the capital you lock pays the buyer.' },
    {
      title: 'Bid capital and a yearly rate',
      body: 'Enter the capital to lock and the rate you want, up to the buyer’s maximum. The cheapest bids fill the request, and every accepted backer earns the rate of the last bid needed.',
    },
    { title: 'Sign in your wallet', body: 'Your full capital goes to your own escrow. You can withdraw the bid while the auction is open.' },
    {
      title: 'Follow the result',
      body: 'After clearing you are paid the price. If the trigger is met, your accepted share pays the buyer; if not, it comes back to you after the term.',
    },
  ];
  return (
    <main className="ps-container back">
      <p className="wal__back">
        <Link href="/">← Home</Link>
      </p>
      <header className="ps-page-head">
        <span className="ps-eyebrow">For backers</span>
        <h1>Back a request</h1>
        <p>Put capital behind a risk you understand, at the rate you choose. You can lose the share that is accepted if the trigger is met.</p>
      </header>
      <section aria-labelledby="back-open">
        <h2 id="back-open">Open requests</h2>
        <BackList />
      </section>
      <section aria-labelledby="back-how">
        <h2 id="back-how">How it works</h2>
        <ol className="wal__steps">
          {steps.map((s, i) => (
            <li key={s.title} className="wal__step">
              <span className="wal__n" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
