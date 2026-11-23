import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TEMPLATE_INFO } from '@parasol/core';
import { isRetiredTemplate } from '../../lib/request-templates';
import TemplatesPage from './page';

const open = TEMPLATE_INFO.filter((t) => !isRetiredTemplate(t.id));

describe('/templates (E7-S3, SPEC §9 screen 5; E10-S1)', () => {
  const html = renderToStaticMarkup(createElement(TemplatesPage));

  it('shows the two open templates as a list with one heading each', () => {
    expect(open).toHaveLength(2);
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html.match(/<h2 /g)).toHaveLength(2);
  });

  it('shows question, source, licence, basis risk and protection count for each open template', () => {
    for (const t of open) {
      expect(html).toContain(escape(t.question));
      expect(html).toContain(escape(t.source.name));
      expect(html).toContain(escape(t.source.licence));
      expect(html).toContain(escape(t.basisRisk));
    }
    expect(html.match(/Protections using this template:/g)).toHaveLength(2);
  });

  it('leaves the retired earthquake template out (E10-S1)', () => {
    expect(html).not.toMatch(/wildfire[.]perimeter|rain[.]rolling_max|quake[.]magnitude_radius/);
    expect(html).not.toMatch(/earthquake/i);
  });
});

function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}
