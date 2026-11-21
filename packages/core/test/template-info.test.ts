import { describe, expect, it } from 'vitest';
import { TEMPLATE_INFO, TEMPLATE_WAITING_DAYS, templateInfo } from '../src/index';

describe('template info (SPEC §4, §12; D20)', () => {
  it('describes exactly the three v1 templates in the registry', () => {
    expect(TEMPLATE_INFO.map((t) => t.id).sort()).toEqual(Object.keys(TEMPLATE_WAITING_DAYS).sort());
  });

  it('gives every template a question, source, licence and basis-risk note', () => {
    for (const t of TEMPLATE_INFO) {
      expect(t.question.length).toBeGreaterThan(0);
      expect(t.source.name.length).toBeGreaterThan(0);
      expect(t.source.licence.length).toBeGreaterThan(0);
      expect(t.basisRisk.length).toBeGreaterThan(0);
    }
  });

  it('never uses insurance vocabulary', () => {
    const text = JSON.stringify(TEMPLATE_INFO).toLowerCase();
    for (const word of ['policy', 'premium', 'claim', 'adjuster']) expect(text).not.toContain(word);
  });

  it('looks up a template by id and rejects unknown ids', () => {
    expect(templateInfo('rain.rolling_max').source.licence).toBe('CC BY 4.0');
    expect(() => templateInfo('drought.rolling_min')).toThrow('unknown template');
  });
});
