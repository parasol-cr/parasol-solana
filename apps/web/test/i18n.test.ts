// @vitest-environment jsdom
// Spanish display text (E14): the lookup is pure, and the tree translation never moves nodes and can be undone.
import { afterEach, describe, expect, it } from 'vitest';
import { translateTree } from '../components/i18n/Language';
import { ES } from '../lib/i18n/es';
import { parseLang } from '../lib/i18n/lang';
import { toSpanish } from '../lib/i18n/translate';

const tick = () => new Promise((r) => setTimeout(r, 0));
let undo: (() => void) | undefined;
afterEach(() => undo?.());

describe('language', () => {
  it('translates every part of the home example', () => {
    expect(toSpanish('Example: 100,000 USDC of protection clearing at ')).toBe('Ejemplo: 100,000 USDC de protección que cierran al ');
    expect(toSpanish(' USDC for the year.')).toBe(' USDC por el año.');
  });

  it('defaults to English', () => {
    expect(parseLang(undefined)).toBe('en');
    expect(parseLang('fr')).toBe('en');
    expect(parseLang('es')).toBe('es');
  });

  it('keeps whitespace and leaves unknown text, amounts and addresses alone', () => {
    expect(toSpanish(' The market ')).toBe(' El mercado ');
    for (const s of ['GABC…WXYZ', '1,234.5', '420', 'Tarrazú', 'constructor', '']) expect(toSpanish(s)).toBe(s);
  });

  it('keeps the values inside a sentence', () => {
    expect(toSpanish('4.20 % a year')).toBe('4.20 % anual');
    expect(toSpanish('Rain #9004')).toBe('Lluvia n.º 9004');
    expect(toSpanish('Rain request 9001: open, best funded bid 5.20 % a year, 6 d 23 h left')).toBe(
      'Lluvia, solicitud n.º 9001: abierta, mejor oferta financiada 5.20 % anual, 6 d 23 h restantes',
    );
    expect(toSpanish('22 Nov 2026')).toBe('22 nov 2026');
    expect(toSpanish('≥ 400.0 mm in any 72 h window')).toBe('≥ 400.0 mm en cualquier ventana de 72 h');
    expect(toSpanish('Cleared at 4.20 % a year with 50,000 test USDC filled. Unknown words here.')).toBe(
      'Cerrada a 4.20 % anual con 50,000 USDC de prueba llenados. Unknown words here.',
    );
  });

  it('translates sentence by sentence before a whole-text pattern', () => {
    expect(toSpanish('Fires within 5 km in this data: 2. No nearby requests on this template have cleared yet.')).toBe(
      'Incendios a menos de 5 km en estos datos: 2. Aún no ha cerrado ninguna solicitud cercana con esta plantilla.',
    );
  });

  it('leaves streamed content alone until it has hydrated', async () => {
    document.body.innerHTML = '<div data-streamed="pending"><p>Risk brief</p></div>';
    undo = translateTree(document.body);
    expect(document.body.textContent).toBe('Risk brief');
    document.querySelector('div')!.dataset.streamed = 'ready';
    await tick();
    expect(document.body.textContent).toBe('Resumen de riesgo');
  });

  it('never uses the banned vocabulary', () => {
    for (const es of Object.values(ES)) expect(es).not.toMatch(/p[oó]liza|\bprimas?\b|reclamo|ajustador/i);
  });

  it('translates text and labels in place, follows updates, and restores English', async () => {
    document.body.innerHTML = '<p>The market</p><button aria-label="Open menu">X</button><code>Market</code>';
    const p = document.querySelector('p')!;
    const text = p.firstChild as Text;
    undo = translateTree(document.body);
    expect(p.textContent).toBe('El mercado');
    expect(p.firstChild).toBe(text);
    expect(document.querySelector('button')!.getAttribute('aria-label')).toBe('Abrir menú');
    expect(document.querySelector('code')!.textContent).toBe('Market');

    text.data = 'Loading map…'; // what React does on an update
    document.body.append(Object.assign(document.createElement('h2'), { textContent: 'Bid book' }));
    await tick();
    expect(p.textContent).toBe('Cargando mapa…');
    expect(document.querySelector('h2')!.textContent).toBe('Libro de ofertas');

    undo();
    undo = undefined;
    expect(p.textContent).toBe('Loading map…');
    expect(document.querySelector('h2')!.textContent).toBe('Bid book');
    expect(document.querySelector('button')!.getAttribute('aria-label')).toBe('Open menu');
  });
});
