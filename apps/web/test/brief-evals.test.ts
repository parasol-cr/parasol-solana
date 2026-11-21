import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { writeBrief } from '../lib/ai/brief';
import { buildCase, EVAL_SPECS, type EvalCase } from '../lib/ai/evals/specs';
import { templateBrief } from '../lib/ai/template';
import { validateBrief } from '../lib/ai/validate';

const caseUrl = (id: string) => new URL(`../lib/ai/evals/cases/${id}.json`, import.meta.url);

describe('risk brief eval cases (E8-T1)', () => {
  it('has 20 cases across the three templates', () => {
    expect(EVAL_SPECS).toHaveLength(20);
    const kinds = new Set(EVAL_SPECS.map((s) => (JSON.parse(readFileSync(caseUrl(s.id), 'utf8')) as EvalCase).facts.templateId));
    expect(kinds).toEqual(new Set(['wildfire.perimeter', 'rain.rolling_max', 'quake.magnitude_radius']));
  });

  for (const spec of EVAL_SPECS) {
    it(`${spec.id}: committed facts match the fixtures, and the template text passes the validator`, async () => {
      const fresh = buildCase(spec);
      if (process.env.UPDATE_EVAL_CASES) writeFileSync(caseUrl(spec.id), `${JSON.stringify(fresh, null, 2)}\n`);
      const stored = JSON.parse(readFileSync(caseUrl(spec.id), 'utf8')) as EvalCase;
      expect(stored).toEqual(fresh);
      expect(validateBrief(templateBrief(stored.facts), stored.facts)).toEqual({ ok: true });
      // A failing AI text always falls back to the template, labelled.
      const b = await writeBrief(stored.facts, { generate: async () => 'Backers earned 99.9% last year.' });
      expect(b).toMatchObject({ source: 'template', label: 'Template', text: templateBrief(stored.facts) });
    });
  }
});
