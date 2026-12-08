import type { Metadata } from 'next';
import Link from 'next/link';
import { impliedAnnualPercent } from '@parasol/core';
import { ButtonLink } from '../../../components/Button';
import { Callout } from '../../../components/Callout';
import { Money } from '../../../components/Money';
import { getDb } from '../../../lib/db';
import { getViewMode } from '../../../lib/view-mode-server';
import { RENTAL_TERMS, rentalMeasurement, tarrazuReplay, type TarrazuReplay } from '../../../lib/rental-scenario';
import { tenthsText } from '../../../lib/request-templates';
import './scenario.css';
import { CHAIN_NAME, TEST_NETWORK } from '../../../lib/chain';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Vacation rental scenario · Parasol',
  description: `A guided example: rainfall protection for a Costa Rican vacation rental, priced by an open auction on ${CHAIN_NAME}.`,
};

const day = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC';

async function loadReplay(): Promise<TarrazuReplay> {
  const id = process.env.DEMO_RAIN_REPLAY_REQUEST_ID;
  if (!id) return { available: false, reason: 'No historical replay is configured on this deployment.' };
  try {
    return await tarrazuReplay(await getDb(), id);
  } catch {
    return { available: false, reason: 'The request book could not be read right now.' };
  }
}

export default async function VacationRentalScenario() {
  const m = rentalMeasurement();
  const replay = await loadReplay();
  const test = (await getViewMode()) === 'test'; // test-network wording belongs to the test view (D34)
  const threshold = tenthsText(RENTAL_TERMS.thresholdTenths);
  // "Completed auction" only when the replay's auction has cleared at a recorded rate.
  const auctionCleared = replay.available && replay.clearingRateBps !== undefined;

  return (
    <main className="ps-container scn">
      <p className="scn__back">
        <Link href="/">← Home</Link>
      </p>

      <header className="ps-page-head">
        <span className="ps-eyebrow">Illustrative scenario · Guanacaste vacation rental</span>
        <h1>When heavy rain cuts the road, bookings stop. The costs keep running.</h1>
        <p>
          You own or manage a vacation rental in {RENTAL_TERMS.region}. Guests book through channels such as Airbnb. When a
          storm floods the access road, arrivals are cancelled or postponed, while staff, cleaning, utilities and loan
          payments keep coming. Parasol lets you list a protection against that rainfall and lets an open auction set its
          price.
        </p>
        <Callout tone="info" title={test ? `This is an illustrative example on the ${TEST_NETWORK}.` : 'This is an illustrative example.'}>
          No real rental, booking or loss is shown. Parasol is not connected to Airbnb or any booking platform and does not
          reimburse cancellations.{test ? ' Amounts are test USDC.' : ''}
        </Callout>
      </header>

      <section data-reveal className="scn__section" aria-labelledby="scn-terms">
        <h2 id="scn-terms">The protection, in plain words</h2>
        <dl className="scn__terms">
          <div>
            <dt>Trigger</dt>
            <dd>
              Rain at the rental&apos;s point reaches {threshold} mm in any {RENTAL_TERMS.windowHours}-hour window during the term
              (heavy rainfall template).
            </dd>
          </div>
          <div>
            <dt>Exposure</dt>
            <dd>The owner declares the rental and its value; the limit cannot exceed it. Only the exposed owner can buy.</dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>Backers bid a yearly rate and lock their capacity in their own escrow; the auction clears at one price for everyone.</dd>
          </div>
          <div>
            <dt>Settlement</dt>
            <dd>The operator publishes the result using public data. An arbiter signs the {test ? 'testnet payout.' : 'payout.'}</dd>
          </div>
          <div>
            <dt>Basis risk</dt>
            <dd>
              The trigger measures rainfall, not your bookings. It can fire without a booking loss, or miss a real interruption.
              The {threshold} mm threshold shows the mechanism; it is not a recommendation of commercial terms or price.
            </dd>
          </div>
        </dl>
      </section>

      <section data-reveal className="scn__section" aria-labelledby="scn-history">
        <span className="ps-eyebrow">Historical rainfall observation · Liberia</span>
        <h2 id="scn-history">What the public record shows for this point</h2>
        {m ? (
          <div className="scn__card">
            <p className="scn__figure">
              <strong>{tenthsText(m.observedTenths)} mm</strong> in {RENTAL_TERMS.windowHours} hours, from {day(m.windowStartUtc)} to{' '}
              {day(m.windowEndUtc)}
            </p>
            <p>
              Under these terms the threshold of {threshold} mm would have been reached. This is a historical measurement for
              context, not a payout.
            </p>
            <dl className="scn__dl">
              <div>
                <dt>Source</dt>
                <dd>
                  <a href={m.sourceUrl} target="_blank" rel="noreferrer">
                    {m.dataset.replace(' (models=era5)', '')}
                  </a>{' '}
                  via {m.provider} ({m.licence}). {m.attribution}
                </dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>
                  ERA5 grid cell {m.gridCell.latitude}, {m.gridCell.longitude} for the point {RENTAL_TERMS.lat}, {RENTAL_TERMS.lon} (Liberia,
                  Guanacaste)
                </dd>
              </div>
              <div>
                <dt>Observation window</dt>
                <dd>
                  Hourly data from {m.period.startDate} to {m.period.endDate}
                </dd>
              </div>
              <div>
                <dt>Data fingerprint</dt>
                <dd>
                  <details className="ps-verify">
                        <summary>Show</summary>
                        <code className="scn__hash">{m.sha256}</code>
                      </details>
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <Callout tone="warn" title="No verified measurement is stored for this point.">
            The example stays illustrative; no rainfall figure is shown.
          </Callout>
        )}
      </section>

      {/* The replay section appears only on a deployment that has one; a missing replay is not news to a visitor. */}
      {replay.available ? (
      <section data-reveal className="scn__section" aria-labelledby="scn-replay">
        <span className="ps-eyebrow">
          {auctionCleared ? 'See a completed auction' : 'Separate auction'} · Tarrazú rainfall replay
        </span>
        <h2 id="scn-replay">See the market work on a separate historical case</h2>
        <p className="scn__bridge">
          You&rsquo;ve seen how a rental owner could define a trigger.{' '}
          {auctionCleared
            ? 'Now see how backers priced a separate rainfall request in Tarrazú.'
            : 'A separate rainfall request in Tarrazú shows how backers price one, when this deployment has the replay.'}
        </p>
        <p>
          A coffee farm in Tarrazú, Costa Rica, replayed{test ? ' on the test network' : ''} with recorded November 2024 rainfall. It is not a
          vacation rental; it shows the same template, auction and escrows end to end.
        </p>
        {replay.available ? (
          <div className="scn__card">
            <dl className="scn__dl scn__dl--figures">
              <div>
                <dt>Requested limit</dt>
                <dd>
                  <Money value={replay.limit} maxFraction={6} />
                </dd>
              </div>
              {replay.filledLimit !== undefined ? (
                <div>
                  <dt>Filled limit</dt>
                  <dd>
                    <Money value={replay.filledLimit} maxFraction={6} />
                  </dd>
                </div>
              ) : null}
              {replay.clearingRateBps !== undefined ? (
                <div>
                  <dt>Clearing rate</dt>
                  <dd>{impliedAnnualPercent(replay.clearingRateBps)}% a year</dd>
                </div>
              ) : null}
              {replay.price !== undefined ? (
                <div>
                  <dt>Price set at auction</dt>
                  <dd>
                    <Money value={replay.price} maxFraction={6} />
                  </dd>
                </div>
              ) : null}
              {replay.backers !== undefined ? (
                <div>
                  <dt>Funded backers</dt>
                  <dd>{replay.backers}</dd>
                </div>
              ) : null}
              <div>
                <dt>Result</dt>
                <dd>
                  {replay.outcome
                    ? `${replay.outcome.triggered ? 'Triggered' : 'Not triggered'}${replay.outcome.observedValue !== undefined ? ` (${tenthsText(replay.outcome.observedValue)} mm)` : ''}`
                    : 'Pending: no result published yet'}
                </dd>
              </div>
            </dl>
            <ul className="scn__links">
              <li>
                <Link href={`/requests/${replay.id}`}>Open the request and its bids</Link>
              </li>
              <li>
                <Link href={`/protections/${replay.id}`}>Open the protection, evidence and settlement state</Link>
              </li>
            </ul>
          </div>
        ) : null}
      </section>
      ) : null}

      <section className="scn__section scn__cta" aria-labelledby="scn-next">
        <h2 id="scn-next">{test ? 'Try it on the test network' : 'Try it'}</h2>
        <div className="scn__ctas">
          <ButtonLink href="/request/new" size="lg">
            Request a rainfall protection
          </ButtonLink>
          <ButtonLink href="/templates" variant="secondary" size="lg">
            Read the templates
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
