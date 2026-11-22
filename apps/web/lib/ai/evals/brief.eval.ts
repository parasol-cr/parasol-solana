// Risk brief eval (E8-T1): runs the real model on the 20 committed facts JSONs.
// Pass = at least 95 % of AI texts pass the validator, and every failure is shown as the labelled template text.
// Skipped when ANTHROPIC_API_KEY is not set (CI without a key). Run: `corepack pnpm eval:brief`.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { claudeGenerator, TEMPLATE_LABEL, writeBrief, type Brief } from '../brief';
import { templateBrief } from '../template';
import { validateBrief } from '../validate';
import type { EvalCase } from './specs';

const DIR = new URL('./cases/', import.meta.url);
const CASES: EvalCase[] = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) as EvalCase);
const KEY = process.env.ANTHROPIC_API_KEY;

type Row = { id: string; raw: string | null; error?: string; validatorOk: boolean; brief: Brief };

describe.skipIf(!KEY)('risk brief eval', () => {
  it('≥ 95 % pass the validator and 100 % of failures fall back to the template', async () => {
    expect(CASES).toHaveLength(20);
    const claude = claudeGenerator(KEY!);
    const rows: Row[] = [];
    const queue = [...CASES];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        let raw: string | null = null, error: string | undefined;
        const brief = await writeBrief(c.facts, {
          generate: async (f) => {
            try { raw = await claude(f); return raw; } catch (e) { error = e instanceof Error ? e.message : String(e); throw e; }
          },
        });
        rows.push({ id: c.id, raw, ...(error && { error }), validatorOk: raw !== null && validateBrief(raw, c.facts).ok, brief });
      }
    }));
    rows.sort((a, b) => a.id.localeCompare(b.id));

    for (const r of rows) {
      console.log(`\n[${r.validatorOk ? 'PASS' : 'FAIL'}] ${r.id} → ${r.brief.label}${r.brief.source === 'template' ? ` (${r.brief.reason})` : ''}\n${r.raw ?? r.error ?? ''}`);
    }
    const passed = rows.filter((r) => r.validatorOk).length;
    console.log(`\nValidator pass rate: ${passed}/${rows.length}`);

    expect(passed * 100).toBeGreaterThanOrEqual(95 * rows.length);
    for (const r of rows.filter((x) => !x.validatorOk)) {
      const c = CASES.find((x) => x.id === r.id)!;
      expect(r.brief).toMatchObject({ source: 'template', label: TEMPLATE_LABEL, text: templateBrief(c.facts) });
    }
  });
});
