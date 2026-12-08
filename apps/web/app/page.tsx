import Link from 'next/link';
import { impliedAnnualPercent, protectionPrice } from '@parasol/core';
import { ButtonLink } from '../components/Button';
import { GlyphIcon } from '../components/Badge';
import { HeroMark } from '../components/hero/HeroMark';
import { getViewMode } from '../lib/view-mode-server';
import { demoAvailable } from '../lib/demo-config';
import { MarketPulse } from './MarketPulse';
import { OpenRequests } from './OpenRequests';
import './home.css';
import { CHAIN_NAME, TESTNET_NAME, explorerLink, isSolana } from '../lib/chain';

const USDC = 1_000_000n; // base units per USDC
const YEAR = 365 * 24 * 3600;

// Proof that the web app runs the same pure rules as the core (SPEC §11 test 4).
const examplePrice = protectionPrice(100_000n * USDC, 420, 0, YEAR) / USDC;

const STEPS = [
  {
    n: '1',
    title: 'Define the trigger.',
    body: 'Choose an event that public data can measure and set a payout amount.',
    proof: 'Exposure declared by the buyer, capped at its value',
  },
  {
    n: '2',
    title: 'Let backers bid.',
    body: 'The auction fills the request starting with the lowest bids. The last accepted bid sets one annual rate for every accepted amount.',
    proof: `Each bid locks its capital in its own ${CHAIN_NAME} escrow`,
  },
  {
    n: '3',
    title: 'Verify the result.',
    body: 'Review the public data and any confirmed transfer.',
    proof: 'The operator publishes the result; an arbiter signs the payout',
  },
] as const;

const RISKS = [
  {
    title: 'Vacation rental',
    place: 'Guanacaste, Costa Rica · guided example',
    source: 'ERA5 via Open-Meteo',
    q: 'Does rain over 72 hours pass the threshold at the rental, while bookings stop and costs keep running?',
    href: '/scenarios/vacation-rental',
    link: 'Explore the scenario',
  },
  {
    title: 'Extreme rainfall',
    place: 'Tarrazú, Costa Rica · separate historical case',
    source: 'ERA5 via Open-Meteo',
    q: 'Does rain over 72 hours pass the threshold at the farm?',
  },
  {
    title: 'Wildfire',
    place: 'Pacific Palisades, California',
    source: 'NIFC WFIGS fire perimeters',
    q: 'Does an official fire perimeter reach the circle around the home?',
  },
] as const satisfies readonly { title: string; place: string; source: string; q: string; href?: string; link?: string }[];

export default async function Home() {
  const test = (await getViewMode()) === 'test';
  // The interactive demo (D36) exists only in the test view; the commercial view never links to it.
  const demo = test && demoAvailable();
  return (
    <main>
      <section className="home-hero" aria-labelledby="promise">
        <div className="ps-container">
          <div className="home-hero__copy">
            <span className="home-hero__eyebrow">Open Risk Market</span>
            <h1 id="promise" className="home-hero__title">
              Cover what matters.<span>Let the bids price the risk.</span>
            </h1>
            <p className="home-hero__lede">
              Choose a measurable event and a payout amount. Backers bid to fund it, and public data shows whether the trigger was met.
            </p>
            <div className="home-hero__action">
              <div className="home-hero__buttons">
                <ButtonLink href="/scenarios/vacation-rental" size="lg" className="home-hero__cta">
                  Explore the vacation rental scenario
                </ButtonLink>
                {demo ? (
                  <ButtonLink href="/demo" size="lg" className="home-hero__cta home-hero__cta--demo">
                    Try the demo as a buyer or a backer
                  </ButtonLink>
                ) : null}
              </div>
              <small className="home-hero__note">{test ? `Illustrative scenario · ${TESTNET_NAME}` : 'Illustrative scenario'}</small>
              <HeroMark />
            </div>
          </div>
        </div>
        <div className="ps-container">
          <ul className="home-trust" aria-label="What you can check yourself">
            <li>Public data source</li>
            <li>Collateral in escrow</li>
            <li>Verifiable evidence</li>
          </ul>
        </div>
      </section>

      <div className="ps-container">
        <MarketPulse />
        <OpenRequests replayRequestId={process.env.DEMO_RAIN_REPLAY_REQUEST_ID} />

        <section className="home-section" aria-labelledby="how" data-reveal>
          <span className="ps-eyebrow">How it works</span>
          <h2 id="how">Three steps, all in public</h2>
          <ol className="home-steps" data-reveal-group>
            {STEPS.map((s) => (
              <li key={s.n} className="home-step">
                <span className="home-step__n" aria-hidden="true">
                  {s.n}
                </span>
                <h3>{s.title}</h3>
                <p>{test ? s.body.replace('signs the payout', 'signs the testnet payout') : s.body}</p>
                <p className="home-step__proof">
                  <GlyphIcon glyph="check" size={14} /> {s.proof}
                </p>
              </li>
            ))}
          </ol>
          <p className="home-engine">
            Example: 100,000 USDC of protection clearing at {impliedAnnualPercent(420)}% a year costs{' '}
            {examplePrice.toLocaleString('en-US')} USDC for the year.
          </p>
          {isSolana() && process.env.SOLANA_PROGRAM_ID ? (
            <p className="home-engine">
              Custody: the collateral is held on chain by an escrow program, never by Parasol.{' '}
              <a href={explorerLink(process.env.SOLANA_PROGRAM_ID, 'account')} target="_blank" rel="noreferrer">
                See the escrow program on Solana Explorer
              </a>
            </p>
          ) : null}
        </section>

        <section className="home-section" aria-labelledby="risks" data-reveal>
          <span className="ps-eyebrow">Same market, different risks</span>
          <h2 id="risks">Any asset, any risk you can measure</h2>
          <div className="home-risks" data-reveal-group>
            {RISKS.map((r) => (
              <article key={r.title} className="home-risk" aria-labelledby={`risk-${r.title.toLowerCase().replace(/\s+/g, '-')}`}>
                <h3 id={`risk-${r.title.toLowerCase().replace(/\s+/g, '-')}`}>{r.title}</h3>
                <p className="home-risk__place">{r.place}</p>
                <p>{r.q}</p>
                <p className="home-risk__source">Data: {r.source}</p>
                {'href' in r ? (
                  <p>
                    <Link href={r.href}>{r.link}</Link>
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          <p>
            <Link href="/templates">Read the two trigger templates</Link>: what each one measures, its data source and its
            basis risk.
          </p>
        </section>
      </div>
    </main>
  );
}
