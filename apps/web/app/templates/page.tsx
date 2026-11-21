import type { Metadata } from 'next';
import Link from 'next/link';
import { TEMPLATE_INFO, type TemplateId } from '@parasol/core';

export const metadata: Metadata = {
  title: 'Templates · Parasol by Avantus',
  description: 'The three v1 trigger templates: their questions, data sources, licences and basis risk.',
};

// TODO(E7-S3): count protections per template from the request book once it exists (SPEC §9 screen 5).
const PROTECTION_COUNTS: Readonly<Record<TemplateId, number>> = {
  'wildfire.perimeter': 0,
  'rain.rolling_max': 0,
  'quake.magnitude_radius': 0,
};

const card = { border: '1px solid #ccc', borderRadius: 8, padding: '16px 20px', marginBottom: 24 } as const;

export default function TemplatesPage() {
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px' }}>
      <p>
        <Link href="/">← Home</Link>
      </p>
      <h1>Trigger templates</h1>
      <p>
        Every protection on Parasol uses one of these three templates. Each one answers a yes/no question from public
        data. The payout depends on the measurement, not on your actual loss, so read the basis risk before you buy or
        back a protection.
      </p>
      <ul role="list" style={{ listStyle: 'none', padding: 0 }} aria-label="Templates">
        {TEMPLATE_INFO.map((t) => {
          const count = PROTECTION_COUNTS[t.id];
          const headingId = `template-${t.id.replace(/\./g, '-')}`;
          return (
            <li key={t.id}>
              <article aria-labelledby={headingId} style={card}>
                <h2 id={headingId} style={{ marginTop: 0 }}>
                  {t.title} <code style={{ fontSize: '0.7em', fontWeight: 400 }}>{t.id}</code>
                </h2>
                <p>
                  <strong>Risk:</strong> {t.risk}
                </p>
                <h3>Question</h3>
                <p>{t.question}</p>
                <h3>Data source</h3>
                <dl style={{ margin: 0 }}>
                  <dt>Dataset</dt>
                  <dd>
                    <a href={t.source.url} rel="noreferrer">
                      {t.source.name}
                    </a>
                  </dd>
                  <dt>Publisher</dt>
                  <dd>{t.source.publisher}</dd>
                  <dt>Licence</dt>
                  <dd>
                    {t.source.licence}
                    {t.source.licenceNote ? <>. {t.source.licenceNote}</> : null}
                  </dd>
                </dl>
                <h3>Basis risk</h3>
                <p>{t.basisRisk}</p>
                <h3>Why the buyer cannot move the measurement</h3>
                <p>{t.manipulation}</p>
                <p>
                  <strong>Protections using this template:</strong> {count}
                  {count === 0 ? ' (none yet)' : null}
                </p>
              </article>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
