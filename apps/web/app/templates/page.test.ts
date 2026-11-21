import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TEMPLATE_INFO } from '@parasol/core';
import TemplatesPage from './page';

describe('/templates (E7-S3, SPEC §9 screen 5)', () => {
  const html = renderToStaticMarkup(createElement(TemplatesPage));

  it('shows the three templates as a list with one heading each', () => {
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html.match(/<h2 /g)).toHaveLength(3);
  });

  it('shows question, source, licence, basis risk and protection count for each template', () => {
    for (const t of TEMPLATE_INFO) {
      expect(html).toContain(t.id);
      expect(html).toContain(escape(t.question));
      expect(html).toContain(escape(t.source.name));
      expect(html).toContain(escape(t.source.licence));
      expect(html).toContain(escape(t.basisRisk));
    }
    expect(html.match(/Protections using this template:/g)).toHaveLength(3);
  });
});

function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}
