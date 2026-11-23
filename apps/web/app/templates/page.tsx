import type { Metadata } from 'next';
import Link from 'next/link';
import { TEMPLATE_INFO, type TemplateId } from '@parasol/core';
import { Badge, type Glyph, type Tone } from '../../components/Badge';
import { Callout } from '../../components/Callout';
import { isRetiredTemplate } from '../../lib/request-templates';
import './templates.css';

export const metadata: Metadata = {
  title: 'Templates · Parasol',
  description: 'The two trigger templates open for requests: their questions, data sources, licences and basis risk.',
};

// TODO(E7-S3): count protections per template from the request book once it exists (SPEC §9 screen 5).
const PROTECTION_COUNTS: Readonly<Record<TemplateId, number>> = {
  'wildfire.perimeter': 0,
  'rain.rolling_max': 0,
  'quake.magnitude_radius': 0,
};

const LOOK: Readonly<Record<TemplateId, { tone: Tone; glyph: Glyph }>> = {
  'wildfire.perimeter': { tone: 'warn', glyph: 'bolt' },
  'rain.rolling_max': { tone: 'info', glyph: 'info' },
  'quake.magnitude_radius': { tone: 'accent', glyph: 'alert' },
};

export default function TemplatesPage() {
  return (
    <main className="ps-container tpl">
      <p className="tpl__back">
        <Link href="/">← Home</Link>
      </p>
      <header className="ps-page-head">
        <span className="ps-eyebrow">Reference · SPEC §4</span>
        <h1>Trigger templates</h1>
        <p>
          Every new protection on Parasol uses one of these two templates. Each one answers a yes/no question from public
          data. The payout depends on the measurement, not on your actual loss, so read the basis risk before you buy or
          back a protection.
        </p>
      </header>
      <ul role="list" className="tpl__list" aria-label="Templates" data-reveal-group>
        {TEMPLATE_INFO.filter((t) => !isRetiredTemplate(t.id)).map((t) => {
          const count = PROTECTION_COUNTS[t.id];
          const headingId = `template-${t.id.replace(/\./g, '-')}`;
          const look = LOOK[t.id];
          return (
            <li key={t.id}>
              <article aria-labelledby={headingId} className="tpl__card">
                <header className="tpl__head">
                  <Badge tone={look.tone} glyph={look.glyph}>
                    {t.risk}
                  </Badge>
                  <h2 id={headingId} className="tpl__title">
                    {t.title} <code className="tpl__id">{t.id}</code>
                  </h2>
                </header>

                <div className="tpl__body">
                  <div className="tpl__main">
                    <h3>Question</h3>
                    <p className="tpl__question">{t.question}</p>
                    <h3>Basis risk</h3>
                    <Callout title="What this can get wrong.">{t.basisRisk}</Callout>
                    <h3>Why the buyer cannot move the measurement</h3>
                    <p>{t.manipulation}</p>
                  </div>

                  <aside className="tpl__side" aria-label={`${t.title} data source`}>
                    <h3>Data source</h3>
                    <dl className="tpl__dl">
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
                    <p className="tpl__count">
                      <strong>Protections using this template:</strong> <span className="tpl__count-n">{count}</span>
                      {count === 0 ? ' (none yet)' : null}
                    </p>
                  </aside>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
