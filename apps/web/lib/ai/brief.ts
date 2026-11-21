// Risk brief for backers (SPEC §8, D17). Server only: it reads ANTHROPIC_API_KEY from the environment.
// An LLM writes a short brief from the facts JSON only; `validateBrief` checks every number against that JSON.
// Anything else (no key, no network, refusal, a number not in the JSON) shows the deterministic template text.
// The AI never sees or touches clearing, escrows or payouts: its only input is the facts JSON, its only output text.
import Anthropic from '@anthropic-ai/sdk';
import type { RiskFacts } from '@parasol/resolver';
import { templateBrief } from './template';
import { MAX_BRIEF_WORDS, validateBrief } from './validate';

if (typeof window !== 'undefined') throw new Error('lib/ai/brief is server only');

export const BRIEF_MODEL = 'claude-opus-5-5';
export const AI_LABEL = 'AI-written, numbers checked';
export const TEMPLATE_LABEL = 'Template';

export type Brief =
  | { source: 'ai'; label: typeof AI_LABEL; text: string }
  | { source: 'template'; label: typeof TEMPLATE_LABEL; text: string; reason: string };

/** Produces the AI text for a facts JSON, or null when it cannot (no key, refusal, truncated). May throw on network errors. */
export type BriefGenerator = (facts: RiskFacts) => Promise<string | null>;

export const BRIEF_SYSTEM_PROMPT = `You write a short risk brief for backers on Parasol, an open risk market where backers lock test USDC to back parametric protections that pay out when a public measurement crosses a threshold.

The user message is a JSON of public facts about one protection request. Write only from that JSON.

Rules:
- At most ${MAX_BRIEF_WORDS} words of plain prose. No headings, lists or markdown.
- Every number you write must appear in the JSON exactly as written there. Prefer the "display" strings for measured values (for example "462.4 mm", "M7.6", "2.1 km", "4.20%"). Write dates as they appear (YYYY-MM-DD).
- Never compute, round, convert, compare arithmetically or estimate numbers: no differences, ratios, averages, probabilities or unit conversions. Write every number with digits, never in words.
- Say which source and period the data covers, and be clear about what it does not cover (for example a short period, a catalog minimum magnitude, or years only partly covered).
- If there are no nearby clearing rates, say so.
- Use the words protection, price, backer, buyer, trigger and payout. Never use the words policy, premium, claim or adjuster.
- Do not advise whether to back the request and do not predict what will happen.`;

function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
}

/** The default generator: Claude via the Anthropic SDK, with the key from the environment. */
export function claudeGenerator(apiKey: string): BriefGenerator {
  const client = new Anthropic({ apiKey, timeout: 30_000, maxRetries: 1 });
  return async (facts) => {
    const res = await client.beta.messages.create({
      model: BRIEF_MODEL,
      max_tokens: 4000,
      output_config: { effort: 'medium' },
      // Server-side fallback: if the model declines for policy reasons, the API retries on its default fallback.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: BRIEF_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: JSON.stringify(facts) }],
    });
    if (res.stop_reason !== 'end_turn') return null; // refusal or max_tokens: never show a partial brief
    return textOf(res.content);
  };
}

function fallback(facts: RiskFacts, reason: string): Brief {
  return { source: 'template', label: TEMPLATE_LABEL, text: templateBrief(facts), reason };
}

/**
 * The brief to show for a request. Without a key (or a generator) it is the template; with one, the AI text is
 * shown only if `validateBrief` accepts it.
 */
export async function writeBrief(facts: RiskFacts, opts: { generate?: BriefGenerator; apiKey?: string } = {}): Promise<Brief> {
  const apiKey = opts.apiKey ?? process.env.ANTHROPIC_API_KEY;
  const generate = opts.generate ?? (apiKey ? claudeGenerator(apiKey) : undefined);
  if (!generate) return fallback(facts, 'no API key');
  let text: string | null;
  try {
    text = await generate(facts);
  } catch (e) {
    return fallback(facts, `AI unavailable: ${e instanceof Error ? e.name : 'error'}`);
  }
  if (text === null) return fallback(facts, 'AI gave no complete answer');
  const v = validateBrief(text, facts);
  if (!v.ok) return fallback(facts, `AI text rejected: ${v.reasons.join('; ')}`);
  return { source: 'ai', label: AI_LABEL, text };
}
