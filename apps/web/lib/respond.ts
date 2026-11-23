// Shared plumbing for route handlers: every answer is JSON, including unexpected failures.
import type { ApiResult } from './requests-api';

export async function respond(tag: string, run: () => Promise<ApiResult>): Promise<Response> {
  try {
    const { status, body } = await run();
    return Response.json(body, { status });
  } catch (e) {
    console.error(`[${tag}]`, e);
    if (e instanceof Error && e.message.startsWith('Trustless Work')) {
      return Response.json(
        { error: 'The escrow service did not accept this step. Check that your wallet holds enough USDC for the amount, then try again.' },
        { status: 502 },
      );
    }
    return Response.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
  }
}

/** Reads a JSON body; an empty body is `{}`. Returns a 400 Response when it is not JSON. */
export async function readJson(req: Request): Promise<{ json: unknown } | { error: Response }> {
  const text = await req.text();
  if (text.trim() === '') return { json: {} };
  try {
    return { json: JSON.parse(text) };
  } catch {
    return { error: Response.json({ error: 'The request body must be JSON.' }, { status: 400 }) };
  }
}

// Parasol's rule checks read the rule clock: real time, or the test-network demo clock when it is on (D29).
export { ruleNow } from './demo-clock';

export const notFound = (what: string): Response => Response.json({ error: `${what} not found.` }, { status: 404 });
