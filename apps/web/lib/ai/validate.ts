// Deterministic validator for the risk brief (SPEC §8, D17, SPEC test 17). Every number in the text must exist
// in the facts JSON; otherwise the brief is rejected and the template text is shown. No AI, no network.
//
// Numbers are compared as canonical decimal strings ("462.4", "23448"), never as floats. Comma and period are
// both accepted as decimal or thousands separators; a token that could be read either way ("4,624") passes if
// either reading is in the JSON. Numbers inside JSON strings count too (dates, "462.4 mm", fire names), and
// signs are ignored (longitude -84 may be written "84° W").

export const MAX_BRIEF_WORDS = 120;

/** Words Parasol never uses (CLAUDE.md vocabulary). */
const BANNED = /\b(polic(y|ies)|premiums?|claim(s|ed|ing)?|adjusters?)\b/i;

/** Spelled-out numbers the model is told not to use; each must still exist in the JSON if it appears. */
const NUMBER_WORDS: Record<string, string> = {
  zero: '0', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17',
  eighteen: '18', nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70',
  eighty: '80', ninety: '90', dozen: '12', hundred: '100', thousand: '1000', million: '1000000', billion: '1000000000',
};

/** Digits with optional `.`/`,` (or no-break space) groups; never a plain space, which separates numbers. */
const NUMBER_TOKEN = /\d+(?:[.,\u00a0\u202f]\d+)*/g;

/** Canonical form of an integer part and a fraction part: no leading zeros, no trailing fraction zeros. */
function canonical(intPart: string, fracPart = ''): string {
  const i = intPart.replace(/^0+(?=\d)/, '');
  const f = fracPart.replace(/0+$/, '');
  return f ? `${i}.${f}` : i;
}

/** Every value a numeric token may stand for. */
export function readings(token: string): string[] {
  const t = token.replace(/[\u00a0\u202f]/g, '');
  const commas = (t.match(/,/g) ?? []).length;
  const dots = (t.match(/\./g) ?? []).length;
  if (commas === 0 && dots === 0) return [canonical(t)];
  if (commas > 0 && dots > 0) {
    // The last separator is the decimal one; the other kind groups thousands ("1.234,5" or "1,234.5").
    const dec = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    const at = t.lastIndexOf(dec);
    return [canonical(t.slice(0, at).replace(/[.,]/g, ''), t.slice(at + 1))];
  }
  const sep = commas > 0 ? ',' : '.';
  const parts = t.split(sep);
  if (parts.length > 2) {
    // Repeated separator: thousands groups ("1.234.567"); anything else is read as separate numbers.
    return parts.slice(1).every((p) => p.length === 3) ? [canonical(parts.join(''))] : parts.map((p) => canonical(p));
  }
  const [a, b] = parts as [string, string];
  const decimal = canonical(a, b);
  const couldGroup = b.length === 3 && a.length <= 3 && !a.startsWith('0');
  return couldGroup ? [decimal, canonical(a + b)] : [decimal];
}

/** The canonical numbers found in a string. */
function numbersInText(s: string): { token: string; values: string[] }[] {
  return [...s.matchAll(NUMBER_TOKEN)].map((m) => ({ token: m[0], values: readings(m[0]) }));
}

/** Every number in a facts JSON, from numeric values and from strings, as canonical strings. */
export function factNumbers(facts: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return;
      for (const n of numbersInText(String(Math.abs(v)))) n.values.forEach((x) => out.add(x));
    } else if (typeof v === 'string') {
      for (const n of numbersInText(v)) n.values.forEach((x) => out.add(x));
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(facts);
  return out;
}

export type Validation = { ok: true } | { ok: false; reasons: string[] };

export function countWords(text: string): number {
  return text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
}

/** Accepts the brief only if it is non-empty, short, uses Parasol's words, and every number is in the facts. */
export function validateBrief(text: string, facts: unknown): Validation {
  const reasons: string[] = [];
  if (text.trim() === '') reasons.push('empty brief');
  const words = countWords(text);
  if (words > MAX_BRIEF_WORDS) reasons.push(`${words} words, more than ${MAX_BRIEF_WORDS}`);
  const banned = BANNED.exec(text);
  if (banned) reasons.push(`uses the word "${banned[0]}"`);

  const known = factNumbers(facts);
  for (const n of numbersInText(text)) {
    if (!n.values.some((v) => known.has(v))) reasons.push(`number "${n.token}" is not in the facts`);
  }
  for (const m of text.matchAll(/\b[a-z]+\b/gi)) {
    const v = NUMBER_WORDS[m[0].toLowerCase()];
    if (v !== undefined && !known.has(v)) reasons.push(`number word "${m[0]}" is not in the facts`);
  }
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}
