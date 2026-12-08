/**
 * The message of a thrown error, without trailing periods or spaces, for a status line that adds its own
 * punctuation ("Could not connect: <message>. Is …?"). Wallets often end their messages with a period.
 */
export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  return raw.trim().replace(/[.\s]+$/, '');
}
