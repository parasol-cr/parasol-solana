import Link from 'next/link';
import { BPS, impliedAnnualPercent, protectionPrice } from '@parasol/core';

const USDC = 1_000_000n; // base units per USDC
const YEAR = 365 * 24 * 3600;

// Proof that the web app runs the same pure rules as the core (SPEC §11 test 4).
const examplePrice = protectionPrice(100_000n * USDC, 420, 0, YEAR) / USDC;

export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '32px 16px' }}>
      <h1>Parasol by Avantus</h1>
      <p>
        <strong>Parasol is not an insurer. It is an open risk market.</strong> No policies, no adjusters: just public
        data and code.
      </p>
      <p>
        Engine check: 100,000 USDC of protection clearing at {impliedAnnualPercent(420)}% a year costs{' '}
        {examplePrice.toLocaleString('en-US')} USDC (rates in basis points, {BPS.toString()} = 100%).
      </p>
      <nav aria-label="Main">
        <ul>
          <li>
            <Link href="/templates">The three trigger templates</Link>: what each one measures, its data source and
            its basis risk.
          </li>
        </ul>
      </nav>
    </main>
  );
}
