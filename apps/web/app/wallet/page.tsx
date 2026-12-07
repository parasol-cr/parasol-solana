import type { Metadata } from 'next';
import Link from 'next/link';
import { Callout } from '../../components/Callout';
import { isSolana, TEST_NETWORK } from '../../lib/chain';
import { getViewMode } from '../../lib/view-mode-server';
import { TestFunds } from './TestFunds';
import './wallet.css';

export const metadata: Metadata = {
  title: 'Get a wallet · Parasol',
  description: isSolana() ? 'Set up Phantom or Solflare on Solana Devnet in about two minutes.' : 'Create a Stellar wallet with Varial in about two minutes.',
};

// Varial (formerly Freighter) in the Chrome Web Store, by its extension id.
const VARIAL_STORE = 'https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk';
const PHANTOM = 'https://phantom.com/download';
const SOLFLARE = 'https://solflare.com/download';

/** Solana devnet (D35): Phantom or Solflare; Parasol pays every fee and mints test USDC, so no SOL is needed. */
function SolanaSteps({ test }: { test: boolean }) {
  return (
    <ol className="wal__steps" data-reveal-group>
      <li className="wal__step">
        <span className="wal__n" aria-hidden="true">
          1
        </span>
        <div>
          <h2>Install Phantom or Solflare</h2>
          <p>
            Add{' '}
            <a href={PHANTOM} target="_blank" rel="noreferrer">
              Phantom
            </a>{' '}
            or{' '}
            <a href={SOLFLARE} target="_blank" rel="noreferrer">
              Solflare
            </a>{' '}
            to your browser and create a wallet. Write the recovery phrase on paper.
          </p>
          <Callout tone="warn" title="Keep the recovery phrase to yourself.">
            Nobody from Parasol will ever ask for it, and no page here has a field for it.
          </Callout>
        </div>
      </li>
      <li className="wal__step">
        <span className="wal__n" aria-hidden="true">
          2
        </span>
        <div>
          <h2>Switch to Devnet</h2>
          <p>
            Parasol runs on the Solana test network. In Phantom, open Settings, then Developer Settings, and turn on Testnet Mode with
            Solana Devnet. In Solflare, choose Devnet in the network menu.
          </p>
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
                Press <strong>Connect wallet</strong>, approve the sign-in message, then press <strong>Get test funds</strong>. Parasol sends
                test USDC to your wallet and pays every Solana fee, so you never need SOL.
              </p>
              <TestFunds />
            </>
          ) : (
            <>
              <h2>Connect your wallet</h2>
              <p>
                Press <strong>Connect wallet</strong> in the top bar and approve the sign-in message. It proves the account is yours; it moves
                no funds.
              </p>
            </>
          )}
        </div>
      </li>
    </ol>
  );
}

export default async function WalletPage() {
  // The commercial view (D34) leaves out test funds; one line still says which network the wallet must use.
  const test = (await getViewMode()) === 'test';
  return (
    <main className="ps-container wal">
      <p className="wal__back">
        <Link href="/">← Home</Link>
      </p>
      <header className="ps-page-head">
        <span className="ps-eyebrow">{test ? `About two minutes · ${TEST_NETWORK}` : 'About two minutes'}</span>
        <h1>{test ? 'Get a wallet and test USDC' : 'Get a wallet'}</h1>
        <p>
          Your wallet is your account on Parasol. It lives in your browser, and only you hold its keys: Parasol never sees your
          secret key, recovery phrase or password, and never holds your funds.
        </p>
      </header>

      {isSolana() ? <SolanaSteps test={test} /> : (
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
      )}

      <p className="wal__next">
        Done? <Link href="/scenarios/vacation-rental">Explore the vacation rental scenario</Link> or{' '}
        <Link href="/#open-requests">back a request</Link>.
      </p>
    </main>
  );
}
