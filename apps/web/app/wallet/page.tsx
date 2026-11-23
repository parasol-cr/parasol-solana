import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout } from '../../components/Callout';
import { getViewMode } from '../../lib/view-mode-server';
import { TestFunds } from './TestFunds';
import './wallet.css';

export const metadata: Metadata = {
  title: 'Get a wallet · Parasol',
  description: 'Create a Stellar test-network wallet with Varial and get test USDC in about two minutes.',
};

// Varial (formerly Freighter) in the Chrome Web Store, by its extension id.
const VARIAL_STORE = 'https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk';

export default async function WalletPage() {
  // The commercial view (D34) leaves out test funds; one line still says which network the wallet must use.
  const test = (await getViewMode()) === 'test';
  return (
    <main className="ps-container wal">
      <p className="wal__back">
        <Link href="/">← Home</Link>
      </p>
      <header className="ps-page-head">
        <span className="ps-eyebrow">{test ? 'About two minutes · Stellar test network' : 'About two minutes'}</span>
        <h1>{test ? 'Get a wallet and test USDC' : 'Get a wallet'}</h1>
        <p>
          Your wallet is your account on Parasol. It lives in your browser, and only you hold its keys: Parasol never sees your
          secret key, recovery phrase or password, and never holds your funds.
        </p>
      </header>

      <ol className="wal__steps" data-reveal-group>
        <li className="wal__step">
          <span className="wal__n" aria-hidden="true">
            1
          </span>
          <div>
            <h2>Install Varial</h2>
            <p>
              Varial (formerly Freighter) is the Stellar wallet for your browser. Add it from the{' '}
              <a href={VARIAL_STORE} target="_blank" rel="noreferrer">
                Chrome Web Store
              </a>{' '}
              and pin it to the toolbar.
            </p>
          </div>
        </li>
        <li className="wal__step">
          <span className="wal__n" aria-hidden="true">
            2
          </span>
          <div>
            <h2>{test ? 'Create an account on Test Net' : 'Create an account'}</h2>
            <p>
              Open Varial, choose <strong>Create new wallet</strong>, pick a password and write the recovery phrase on paper.{' '}
              {test ? (
                <>
                  Then open the network menu and choose <strong>Test Net</strong>.
                </>
              ) : null}
            </p>
            {test ? null : <p className="wal__note">Parasol runs on the Stellar testnet: choose Test Net in Varial&apos;s network menu.</p>}
            <Callout tone="warn" title="Keep the recovery phrase to yourself.">
              Nobody from Parasol will ever ask for it, and no page here has a field for it.
            </Callout>
          </div>
        </li>
        <li className="wal__step">
          <span className="wal__n" aria-hidden="true">
            3
          </span>
          <div>
            {test ? (
              <>
            <h2>Connect and get test funds</h2>
            <p>
              Press <strong>Connect wallet</strong>, then <strong>Get test funds</strong>. Parasol asks the test network&apos;s Friendbot for test XLM,
              prepares one transaction that adds test USDC to your wallet and swaps test XLM for it, and you approve it once in
              Varial.
            </p>
            <TestFunds />
              </>
            ) : (
              <>
                <h2>Connect your wallet</h2>
                <p>
                  Press <strong>Connect wallet</strong> in the top bar and approve the sign-in message in Varial. It proves the
                  account is yours; it moves no funds.
                </p>
              </>
            )}
          </div>
        </li>
      </ol>

      <p className="wal__next">
        Done? <Link href="/scenarios/vacation-rental">Explore the vacation rental scenario</Link> or{' '}
        <Link href="/#open-requests">back a request</Link>.
      </p>
    </main>
  );
}
