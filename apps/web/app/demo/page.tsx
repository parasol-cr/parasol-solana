// /demo: the interactive demo (D36). Test view only; in the commercial view this page does not exist.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { demoAvailable, demoParticipants } from '../../lib/demo-config';
import { getViewMode } from '../../lib/view-mode-server';
import { DemoHub } from './DemoHub';
import './demo.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Try the demo · Parasol',
  description: 'Try Parasol as a buyer or as a backer with your own wallet on Solana devnet, in about three minutes.',
};

export default async function DemoPage() {
  if ((await getViewMode()) !== 'test' || !demoAvailable()) notFound();
  return (
    <main className="ps-container demo">
      <span className="ps-eyebrow">Test view · Solana devnet</span>
      <h1>Try Parasol in three minutes</h1>
      <p className="demo__lede">
        Play either side of the market with your own wallet. The other side is played by <strong>automated demo participants</strong>,
        labelled as such. Every escrow and every transfer is a real Solana devnet transaction you can open on Solana Explorer. You need no
        SOL: Parasol pays every network fee.
      </p>
      <DemoHub participants={demoParticipants()!} />
    </main>
  );
}
