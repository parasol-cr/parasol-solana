// The risk brief as shown (SPEC §8, D17, E8): the label says how the text was made ("AI-written, numbers checked"
// or "Template"), the text, and where the data came from. Information, never advice. Pure: no data loading.
import type { ReactNode } from 'react';
import { Badge } from '../../../../components/Badge';
import { Card } from '../../../../components/Card';
import type { Brief } from '../../../../lib/ai/brief';

export type RiskBriefCardView = { brief: Brief; provenance: { sourceUrls: string[]; retrievedAtUtc: string } };

export function RiskBriefShell({ children }: { children: ReactNode }) {
  return (
    <Card
      title="Risk brief"
      eyebrow="Public facts about this point"
      headingId="risk-brief"
      description="A short summary of the stored public data the trigger reads. It is information, not advice: it does not say whether to back this request."
    >
      {children}
    </Card>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function RiskBriefCard({ view }: { view: RiskBriefCardView | null }) {
  if (!view) {
    return (
      <RiskBriefShell>
        <p className="rq-brief__text">No stored public data covers this point, so there is no brief.</p>
      </RiskBriefShell>
    );
  }
  const { brief, provenance } = view;
  const ai = brief.source === 'ai';
  // One link per host: a fixture may cite several query URLs on the same service.
  const sources = [...new Map(provenance.sourceUrls.map((u) => [hostOf(u), u])).entries()];
  const why = ai
    ? 'Written by AI from the public facts only; every number in it was checked against those facts.'
    : brief.reason === 'no API key'
      ? 'Facts only: no AI is configured here, so this text is filled in from the public facts.'
      : 'Facts only: the AI text was not used, so this text is filled in from the public facts.';
  return (
    <RiskBriefShell>
      <div className="rq-brief">
        <p className="rq-brief__label">
          <Badge tone={ai ? 'accent' : 'neutral'} glyph={ai ? 'check' : 'info'}>
            {brief.label}
          </Badge>
          <span className="rq-brief__why">{why}</span>
        </p>
        <p className="rq-brief__text">{brief.text}</p>
        <p className="rq-brief__source">
          Source data retrieved {provenance.retrievedAtUtc.slice(0, 10)}
          {sources.length > 0 ? ' from ' : ''}
          {sources.map(([host, u], i) => (
            <span key={host}>
              {i > 0 ? ', ' : ''}
              <a href={u} rel="noreferrer" target="_blank">
                {host}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </span>
          ))}
          . Past data does not predict what will happen during this term.
        </p>
      </div>
    </RiskBriefShell>
  );
}
