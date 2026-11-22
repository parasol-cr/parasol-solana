// @vitest-environment jsdom
// Automated accessibility check (E7-T1): axe-core on the server-rendered markup of the components the core flows
// use: charts and their text alternatives, trigger evidence for the three replays, the risk brief, form fields,
// status badges and callouts. jsdom has no layout, so colour contrast, target size and reflow are checked in the
// browser instead (see the E7-T1 pull request); everything axe can judge from the DOM is checked here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clear } from '@parasol/core';
import type { OutcomeRecord, ProtectionRequestRecord } from '@parasol/db';
import axe from 'axe-core';
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RiskBriefCard } from '../app/requests/[id]/_components/RiskBriefCard';
import { Address } from '../components/Address';
import { Badge, StatusPill } from '../components/Badge';
import { Callout } from '../components/Callout';
import { Card } from '../components/Card';
import { Checkbox, Field, Fieldset, Input, Select } from '../components/Field';
import { Money, Rate } from '../components/Money';
import { Stat, StatGroup } from '../components/Stat';
import { BidCurveChart } from '../components/charts/BidCurveChart';
import { MarketVsHistory } from '../components/charts/MarketVsHistory';
import { PriceLegend } from '../components/charts/PriceLegend';
import { TriggerEvidence } from '../components/charts/TriggerEvidence';
import { buildBidCurve, type BookBid } from '../lib/charts/bid-curve';
import { evidenceFor } from '../lib/evidence';
import { historyForRequest } from '../lib/market-history';

const U = 1_000_000n;

/** Renders the element inside a <main> landmark and returns axe's WCAG 2.x A/AA violations, as readable lines. */
async function violations(el: ReactElement): Promise<string[]> {
  document.documentElement.lang = 'en';
  document.title = 'a11y test';
  document.body.innerHTML = `<main>${renderToStaticMarkup(el)}</main>`;
  const res = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } }, // needs layout; checked in the browser
  });
  return res.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} — ${n.failureSummary ?? ''}`));
}

function curve(final: boolean) {
  const bids: BookBid[] = [
    { id: '1', capacity: 60n * U, rateBps: 300, placedAt: 1 },
    { id: '2', capacity: 60n * U, rateBps: 400, placedAt: 2 },
    { id: '3', capacity: 30n * U, rateBps: 700, placedAt: 3 },
  ];
  const r = clear(
    { limit: 100n * U, minFill: 0n, maxRateBps: 1000, termStart: 0, termEnd: 365 * 86_400, auctionEnd: 2_000_000_000 },
    'buyer',
    bids.map((b) => ({ id: BigInt(b.id), backer: `b${b.id}`, capacity: b.capacity, rateBps: b.rateBps, placedAt: b.placedAt })),
  );
  const accepted = new Map(r.status === 'cleared' ? r.shares.map((s) => [s.bidId.toString(), s.amount]) : []);
  return buildBidCurve({ bids, limit: 100n * U, maxRateBps: 1000, accepted, final });
}

const sha = (file: string) => (JSON.parse(readFileSync(join(process.cwd(), 'data', file), 'utf8')) as { sha256: string }).sha256;
const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const request = (templateId: string, lat: number, lon: number, params: Record<string, number>, threshold: number | undefined, termStart: string, termEnd: string) =>
  ({
    id: 1n, status: 'cleared', replay: true, buyer: 'G', templateId, templateVersion: 1, latMicro: Math.round(lat * 1e6), lonMicro: Math.round(lon * 1e6),
    params, ...(threshold !== undefined ? { threshold } : {}), limit: 100n, minFill: 0n, maxRateBps: 1000,
    termStart: unix(termStart), termEnd: unix(termEnd), auctionEnd: unix(termStart) - 86_400, depositEscrowId: null,
    exposure: { kind: 'home', declaredValue: 500n },
  }) as ProtectionRequestRecord;
const outcome = (o: Partial<OutcomeRecord>): OutcomeRecord => ({ triggered: true, evidenceRef: '', dataVersion: 'v', dataSha256: '', retrievedAtUtc: '2026-11-21T00:00:00Z', postedAt: 0, ...o });

describe('axe: no WCAG 2.2 A/AA violations in the core components', () => {
  it('the check itself catches a violation (a nameless button, an unlabelled input)', async () => {
    const found = await violations(h('div', null, h('button', { type: 'button' }), h('input', { type: 'text' })));
    expect(found.some((v) => v.startsWith('button-name'))).toBe(true);
    expect(found.some((v) => v.startsWith('label'))).toBe(true);
  });

  it('form fields, badges, callouts, cards, stats, money and addresses', async () => {
    const el = h('form', null, [
      h(Fieldset, {
        key: 'fs',
        legend: 'Amount and auction',
        hint: 'Test USDC only.',
        children: [
          h(Field, { key: 'limit', label: 'Limit', hint: 'Paid in full if the trigger fires.', children: (p) => h(Input, { ...p, inputMode: 'numeric', defaultValue: '100' }) }),
          h(Field, { key: 'tpl', label: 'Template', error: 'Pick a template.', children: (p) => h(Select, { ...p, children: h('option', { value: 'a' }, 'Wildfire') }) }),
          h(Checkbox, { key: 'exp', label: 'I am exposed to this asset' }),
        ],
      }),
      h(Badge, { key: 'b', tone: 'warn', glyph: 'clock', children: 'Waiting for more capacity' }),
      h(StatusPill, { key: 's', status: 'cleared' }),
      h(Callout, { key: 'c', tone: 'danger', title: 'Error.', role: 'alert', children: 'The server answered 500.' }),
      h(Card, {
        key: 'card',
        title: 'Bid book',
        headingId: 'book',
        eyebrow: 'Cheapest first',
        children: [
          h(StatGroup, {
            key: 'g',
            label: 'Key figures',
            children: [h(Stat, { key: 'l', label: 'Limit', value: h(Money, { value: 100n * U }) }), h(Stat, { key: 'r', label: 'Max rate', value: h(Rate, { bps: 1000 }) })],
          }),
          h(Address, { key: 'a', value: 'GAUV2HYVDAM3S47YZHWC2YQ4VXQ7MZ2XGJ4L5BNQ7VJ6KX3CQZ4M47ZZ' }),
        ],
      }),
    ]);
    expect(await violations(el)).toEqual([]);
  });

  it('bid curve chart, open and cleared', async () => {
    expect(await violations(h(BidCurveChart, { curve: curve(false), idPrefix: 'open' }))).toEqual([]);
    expect(await violations(h(BidCurveChart, { curve: curve(true), idPrefix: 'done' }))).toEqual([]);
  });

  it('market price vs history, with and without history', async () => {
    const history = historyForRequest({ templateId: 'quake.magnitude_radius', lat: 10.15, lon: -85.45, params: { radiusKm: 50 }, threshold: 70 });
    expect(history).not.toBeNull();
    expect(await violations(h(MarketVsHistory, { market: { bps: 400, kind: 'clearing' }, history }))).toEqual([]);
    expect(await violations(h(MarketVsHistory, { market: null, history: null }))).toEqual([]);
  });

  it('price map legend and table', async () => {
    const points = [
      { id: '1', status: 'cleared' as const, rateBps: 420, label: 'Wildfire', place: 'Palisades' },
      { id: '2', status: 'open' as const, rateBps: null, label: 'Rainfall', place: 'Tarrazú' },
    ];
    expect(await violations(h(PriceLegend, { points }))).toEqual([]);
  });

  it('trigger evidence for the three replays (rain, quake, wildfire)', async () => {
    const cases = [
      evidenceFor(
        request('rain.rolling_max', 9.66, -84.02, { windowHours: 72 }, 4000, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'),
        outcome({ dataSha256: sha('era5/tarrazu-2024.json'), observedValue: 4624, windowStartUtc: '2024-11-09T19:00:00.000Z', windowEndUtc: '2024-11-12T19:00:00.000Z' }),
      ),
      evidenceFor(
        request('quake.magnitude_radius', 10.15, -85.45, { radiusKm: 50 }, 70, '2012-01-01T00:00:00Z', '2012-12-31T00:00:00Z'),
        outcome({ dataSha256: sha('usgs/nicoya-2012.json'), evidenceRef: 'usp000jrsw', observedValue: 76 }),
      ),
      evidenceFor(
        request('wildfire.perimeter', 34.045, -118.535, { radiusM: 100 }, undefined, '2024-07-01T00:00:00Z', '2025-06-30T00:00:00Z'),
        outcome({ dataSha256: sha('wfigs/palisades-2025.json'), evidenceRef: '2025-CALFD-000738' }),
      ),
    ];
    for (const evidence of cases) {
      expect(evidence).not.toBeNull();
      expect(await violations(h(TriggerEvidence, { evidence: evidence! }))).toEqual([]);
    }
  });

  it('risk brief, template and AI labels', async () => {
    const provenance = { sourceUrls: ['https://earthquake.usgs.gov/fdsnws/event/1/query'], retrievedAtUtc: '2026-11-21T00:00:00Z' };
    expect(await violations(h(RiskBriefCard, { view: { brief: { source: 'template', label: 'Template', text: 'Public data …', reason: 'no API key' }, provenance } }))).toEqual([]);
    expect(await violations(h(RiskBriefCard, { view: { brief: { source: 'ai', label: 'AI-written, numbers checked', text: 'Public data …' }, provenance } }))).toEqual([]);
    expect(await violations(h(RiskBriefCard, { view: null }))).toEqual([]);
  });
});
