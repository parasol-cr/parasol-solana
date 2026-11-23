// English to Spanish lookup for display text (E14). Pure: the dictionary is keyed by the English text as it appears on
// screen, and anything it does not know stays in English.
import { ES } from './es';
import { ES_PATTERNS } from './es-patterns';

const exact = (key: string): string | undefined => (Object.hasOwn(ES, key) ? ES[key] : undefined);

function pattern(key: string): string | undefined {
  for (const [re, to] of ES_PATTERNS) {
    const m = re.exec(key);
    if (m) return typeof to === 'string' ? key.replace(re, to) : to(m, toSpanish);
  }
  return undefined;
}

/** Spanish for `text`, keeping its surrounding whitespace. Text with no entry is tried sentence by sentence. */
export function toSpanish(text: string): string {
  const core = text.trim().replace(/\s+/g, ' ');
  if (!/[A-Za-z]/.test(core)) return text;
  const lead = /^\s*/.exec(text)![0];
  const tail = /\s*$/.exec(text)![0];
  const sentences = core.split(/(?<=[.?!]) (?=[A-Z0-9])/);
  const out = sentences.map((s) => exact(s) ?? pattern(s));
  // Sentences before whole-text patterns, so an open-ended pattern never swallows the next sentence.
  const whole = exact(core) ?? (out.length > 1 && out.every((s) => s !== undefined) ? out.join(' ') : pattern(core));
  if (whole !== undefined) return lead + whole + tail;
  if (out.every((s) => s === undefined)) return text;
  return lead + out.map((s, i) => s ?? sentences[i]!).join(' ') + tail;
}
