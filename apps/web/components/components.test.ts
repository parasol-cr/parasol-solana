import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Address } from './Address';
import { StatusPill } from './Badge';
import { Money } from './Money';
import { Stat, StatGroup } from './Stat';
import { marketItemHref } from '../lib/market-links';
import { TrustPanel, type TrustPanelProps } from './TrustPanel';
import { explorerUrl, formatBps, formatDuration, formatUnits, shortAddress } from './format';

const USDC = 1_000_000n;
const CONTRACT = 'CCAM2MSGMSXRUP2MWZDMCMZDHHKGLLQOJ45NVL3EXHLZVQ3MF3SFUND1';
const HASH = '9f2c1e7a5b0d4c3e8a6f1b2d7c9e0a4f3b5d6c8e1f2a3b4c5d6e7f8091a2b3c4';

describe('format (integer only)', () => {
  it('formats USDC base units with grouping and truncation', () => {
    expect(formatUnits(100_000n * USDC)).toBe('100,000');
    expect(formatUnits('1234567890')).toBe('1,234.56');
    expect(formatUnits(5n)).toBe('0');
    expect(formatUnits(5n, 6, 6)).toBe('0.000005');
    expect(formatUnits(-1_500_000n)).toBe('−1.5');
  });

  it('formats basis points as a percentage', () => {
    expect(formatBps(420)).toBe('4.20 %');
    expect(formatBps(5)).toBe('0.05 %');
    expect(formatBps(10_000)).toBe('100.00 %');
    expect(() => formatBps(4.2)).toThrow();
  });

  it('shortens addresses and builds testnet explorer links', () => {
    expect(shortAddress(CONTRACT)).toBe('CCAM…UND1');
    expect(explorerUrl(CONTRACT)).toBe(`https://stellar.expert/explorer/testnet/contract/${CONTRACT}`);
    expect(explorerUrl(HASH)).toContain('/testnet/tx/');
    expect(explorerUrl('G'.padEnd(56, 'A'))).toContain('/testnet/account/');
  });

  it('formats durations', () => {
    expect(formatDuration(2 * 86_400 + 4 * 3_600 + 59)).toBe('2 d 4 h');
    expect(formatDuration(3 * 3_600 + 12 * 60)).toBe('3 h 12 min');
    expect(formatDuration(-5)).toBe('0 s');
  });
});

describe('Money, Address, StatusPill', () => {
  it('Money shows the amount and the unit', () => {
    const html = renderToStaticMarkup(createElement(Money, { value: 4_200n * USDC }));
    expect(html).toContain('4,200');
    expect(html).toContain('USDC');
  });

  it('Address keeps the full value for screen readers and links to Stellar Expert', () => {
    const html = renderToStaticMarkup(createElement(Address, { value: CONTRACT, kind: 'contract' }));
    expect(html).toContain('CCAM…UND1');
    expect(html).toContain(`>${CONTRACT}<`);
    expect(html).toContain('https://stellar.expert/explorer/testnet/contract/');
  });

  it('StatusPill states the status in words with an icon, not colour alone', () => {
    const html = renderToStaticMarkup(createElement(StatusPill, { status: 'funded' }));
    expect(html).toContain('Funded');
    expect(html).toContain('<svg');
    expect(renderToStaticMarkup(createElement(StatusPill, { status: 'something_new' }))).toContain('something new');
  });
});

describe('TrustPanel (E7-S2)', () => {
  const base: TrustPanelProps = {
    source: { name: 'WFIGS Interagency Fire Perimeters', templateId: 'wildfire.perimeter', templateVersion: 1, dataVersion: '2025-01-31' },
    escrows: [
      { label: 'Buyer deposit', contractId: CONTRACT, status: 'funded', amount: 4_200n * USDC },
      { label: 'Backer 1 collateral', contractId: null, status: 'created' },
    ],
    basisRisk: 'This pays on the public fire perimeter, not on your loss.',
    exposure: { verified: false, kind: 'home', declaredValue: 1_000_000n * USDC },
  };

  it('shows source and version, escrow states with explorer links, basis risk and exposure badge', () => {
    const html = renderToStaticMarkup(createElement(TrustPanel, base));
    expect(html).toContain('WFIGS Interagency Fire Perimeters');
    expect(html).toContain('wildfire.perimeter');
    expect(html).toContain('v1');
    expect(html).toContain('2025-01-31');
    expect(html).toContain(`https://stellar.expert/explorer/testnet/contract/${CONTRACT}`);
    expect(html).toContain('Funded');
    expect(html).toContain('Not created yet');
    expect(html).toContain('1 of 2 funded');
    expect(html).toContain(base.basisRisk);
    expect(html).toContain('Exposure declared, not verified');
  });

  it('shows the evidence hash when present and says so when absent', () => {
    expect(renderToStaticMarkup(createElement(TrustPanel, base))).toContain('No evidence yet');
    const html = renderToStaticMarkup(createElement(TrustPanel, { ...base, evidence: { hash: HASH } }));
    expect(html).toContain(HASH);
    expect(html).not.toContain('No evidence yet');
  });

  it('shows the verified badge at L1', () => {
    const html = renderToStaticMarkup(createElement(TrustPanel, { ...base, exposure: { verified: true } }));
    expect(html).toContain('Exposure verified');
    expect(html).not.toContain('Exposure declared, not verified');
  });
});

describe('clickable market items', () => {
  it('routes open items to their request and cleared items to their protection', () => {
    expect(marketItemHref({ id: '900000000000', status: 'open' })).toBe('/requests/900000000000');
    expect(marketItemHref({ id: '7', status: 'cleared' })).toBe('/protections/7');
  });

  it('Stat with href stretches one link over the tile; without href it stays plain', () => {
    const linked = renderToStaticMarkup(createElement(StatGroup, null, createElement(Stat, { label: 'Open requests', value: 3, href: '#open-requests' })));
    expect(linked).toContain('ps-stat--link');
    expect(linked).toContain('<a class="ps-stretched" href="#open-requests">Open requests</a>');
    expect(linked.match(/<a /g)).toHaveLength(1);
    const plain = renderToStaticMarkup(createElement(StatGroup, null, createElement(Stat, { label: 'Settled', value: 0 })));
    expect(plain).not.toContain('<a ');
    expect(plain).not.toContain('ps-stat--link');
  });
});
