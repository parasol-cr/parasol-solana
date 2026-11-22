import { describe, expect, it } from 'vitest';
import type { RiskFacts } from '@parasol/resolver';
import { AI_LABEL, TEMPLATE_LABEL, writeBrief } from '../lib/ai/brief';
import { templateBrief } from '../lib/ai/template';
import { factNumbers, readings, validateBrief } from '../lib/ai/validate';
import tarrazu from '../lib/ai/evals/cases/08-rain-tarrazu-400.json';
import palisades from '../lib/ai/evals/cases/05-wildfire-2km.json';

const RAIN = tarrazu.facts as RiskFacts;
const FIRE = palisades.facts as RiskFacts;

describe('number readings', () => {
  it('normalises comma/period decimals and thousands separators', () => {
    expect(readings('462.4')).toEqual(['462.4']);
    expect(readings('462,4')).toEqual(['462.4']);
    expect(readings('23,448')).toEqual(['23.448', '23448']);
    expect(readings('23.448')).toEqual(['23.448', '23448']);
    expect(readings('1,234,567')).toEqual(['1234567']);
    expect(readings('1.234,5')).toEqual(['1234.5']);
    expect(readings('1,234.5')).toEqual(['1234.5']);
    expect(readings('23\u00a0448')).toEqual(['23448']);
    expect(readings('400.0')).toEqual(['400']);
    expect(readings('07')).toEqual(['7']);
    expect(readings('0,448')).toEqual(['0.448']);
  });

  it('collects numbers from numeric values and from strings, ignoring sign', () => {
    const n = factNumbers({ a: 4624, b: '462.4 mm', c: -84.02, d: '2024-11-12T19:00:00.000Z', e: ['M7.6'] });
    for (const x of ['4624', '462.4', '84.02', '2024', '11', '12', '19', '0', '7.6']) expect(n.has(x)).toBe(true);
  });
});

describe('validateBrief', () => {
  it('17. rejects a brief containing a number not in the JSON (SPEC test 17)', () => {
    const v = validateBrief('The largest 72 h rainfall was 462.4 mm; the threshold was reached in 3 of 35 years.', RAIN);
    expect(v.ok).toBe(false);
    expect(!v.ok && v.reasons).toEqual(['number "3" is not in the facts', 'number "35" is not in the facts']);
  });

  it('accepts a brief whose numbers are all in the JSON, written with either separator', () => {
    expect(validateBrief('ERA5 data from 2024-07-01 to 2025-07-01: the largest 72 h total was 462,4 mm (4,624 tenths), above the 400.0 mm threshold in 1 of 2 years.', RAIN)).toEqual({ ok: true });
    expect(validateBrief('The nearest perimeter, PALISADES (23,448 acres), is 2.1 km away; 1 fire lies within 5 km.', FIRE)).toEqual({ ok: true });
  });

  it('rejects computed or converted numbers, spelled-out numbers, banned words and long text', () => {
    expect(validateBrief('That is 62.4 mm above the threshold.', RAIN).ok).toBe(false); // a difference
    expect(validateBrief('About 18.2 inches of rain.', RAIN).ok).toBe(false); // a conversion
    expect(validateBrief('It rained hard on three days.', RAIN).ok).toBe(false);
    expect(validateBrief('Backers should price this policy carefully.', RAIN).ok).toBe(false);
    expect(validateBrief(Array.from({ length: 121 }, () => 'word').join(' '), RAIN).ok).toBe(false);
    expect(validateBrief('', RAIN).ok).toBe(false);
  });
});

describe('writeBrief', () => {
  it('no API key → template text, labelled "Template"', async () => {
    const b = await writeBrief(RAIN, { apiKey: '' });
    expect(b).toEqual({ source: 'template', label: TEMPLATE_LABEL, text: templateBrief(RAIN), reason: 'no API key' });
  });

  it('a valid AI text is shown, labelled "AI-written, numbers checked"', async () => {
    const text = 'In ERA5 data for 2024-07-01 to 2025-07-01, the largest 72 h rainfall at this point was 462.4 mm, above the 400.0 mm threshold. No other requests have cleared nearby.';
    expect(await writeBrief(RAIN, { generate: async () => text })).toEqual({ source: 'ai', label: AI_LABEL, text });
  });

  it('a number not in the JSON → template', async () => {
    const b = await writeBrief(RAIN, { generate: async () => 'The threshold was reached in 3 of the last 35 years.' });
    expect(b).toMatchObject({ source: 'template', label: TEMPLATE_LABEL, text: templateBrief(RAIN) });
  });

  it('no network or no complete answer → template', async () => {
    const offline = await writeBrief(RAIN, { generate: async () => { throw new TypeError('fetch failed'); } });
    expect(offline).toMatchObject({ source: 'template', label: TEMPLATE_LABEL, reason: 'AI unavailable: TypeError' });
    expect(await writeBrief(RAIN, { generate: async () => null })).toMatchObject({ source: 'template' });
  });
});
