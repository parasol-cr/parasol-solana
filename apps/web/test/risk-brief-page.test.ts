// The risk brief on the request page (E8): facts from the stored fixture plus nearby clearing rates from the
// database; without ANTHROPIC_API_KEY the facts-only template is shown, labelled "Template".
import { createProtection, createRequest, type Db } from '@parasol/db';
import { openPgliteDb } from '@parasol/db/pglite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RiskBriefCard } from '../app/requests/[id]/_components/RiskBriefCard';
import { TEMPLATE_LABEL } from '../lib/ai/brief';
import { templateBrief } from '../lib/ai/template';
import { nearbyClearingRatesBps, riskBriefFor } from '../lib/risk-brief';

const U = 1_000_000n;
let db: Db;
let close: () => Promise<void>;
const savedKey = process.env.ANTHROPIC_API_KEY;

async function stored(templateId: string, lat: number, lon: number, params: Record<string, number>, threshold?: number) {
  return createRequest(db, {
    buyer: 'GBUYER', templateId, templateVersion: 1, latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6), params,
    ...(threshold !== undefined ? { threshold } : {}), limit: 100n * U, minFill: 100n * U, maxRateBps: 1000,
    termStart: 2_000_000_000, termEnd: 2_030_000_000, auctionEnd: 1_999_000_000, depositEscrowId: null,
    exposure: { kind: 'home', declaredValue: 500n * U },
  });
}

beforeAll(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const opened = await openPgliteDb();
  db = opened.db;
  close = () => opened.client.close();
}, 60_000);

afterAll(async () => {
  if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
  await close();
});

describe('risk brief on the request page', () => {
  it('Palisades without an API key: the facts-only template, labelled, with nearby clearing rates', async () => {
    const other = await stored('wildfire.perimeter', 34.05, -118.53, { radiusM: 100 });
    await createProtection(db, { requestId: other.id, filledLimit: 100n * U, clearingRateBps: 420, price: 4n * U, shares: [] });
    const far = await stored('wildfire.perimeter', 37.0, -120.0, { radiusM: 100 });
    await createProtection(db, { requestId: far.id, filledLimit: 100n * U, clearingRateBps: 900, price: 9n * U, shares: [] });
    const r = await stored('wildfire.perimeter', 34.0459, -118.5265, { radiusM: 100 });

    expect(await nearbyClearingRatesBps(db, { id: r.id, templateId: 'wildfire.perimeter', lat: 34.0459, lon: -118.5265 })).toEqual([420]);
    const view = await riskBriefFor(db, r.id, { templateId: 'wildfire.perimeter', lat: 34.0459, lon: -118.5265, params: { radiusM: 100 } });
    expect(view).not.toBeNull();
    expect(view!.brief).toMatchObject({ source: 'template', label: TEMPLATE_LABEL, reason: 'no API key' });
    expect(view!.brief.text).toBe(templateBrief(view!.facts));
    expect(view!.brief.text).toContain('4.20%');

    const html = renderToStaticMarkup(createElement(RiskBriefCard, { view }));
    expect(html).toContain('>Template<');
    expect(html).toContain('filled in from the public facts');
    expect(html).toContain('not advice');
    expect(html).not.toMatch(/\b(policy|premium|claim|adjuster)/i);
  });

  it('a point no stored data covers has no brief, and says so', async () => {
    const view = await riskBriefFor(db, 999n, { templateId: 'wildfire.perimeter', lat: 0, lon: 0, params: {} });
    expect(view).toBeNull();
    expect(renderToStaticMarkup(createElement(RiskBriefCard, { view }))).toContain('No stored public data covers this point');
  });

  it('an AI brief is labelled as AI-written and checked', () => {
    const html = renderToStaticMarkup(
      createElement(RiskBriefCard, {
        view: { brief: { source: 'ai', label: 'AI-written, numbers checked', text: 'Some text.' }, provenance: { sourceUrls: ['https://example.org/x'], retrievedAtUtc: '2026-01-01T00:00:00Z' } },
      }),
    );
    expect(html).toContain('AI-written, numbers checked');
    expect(html).toContain('example.org');
  });
});
