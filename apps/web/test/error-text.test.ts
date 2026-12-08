// Status lines add their own punctuation after a wallet's error message (lib/error-text.ts).
import { describe, expect, it } from 'vitest';
import { errorText } from '../lib/error-text';

describe('errorText', () => {
  it('drops the trailing period a wallet puts on its message', () => {
    const e = new Error("The app's signature request cannot be shown due to invalid formatting.");
    expect(`Could not connect: ${errorText(e)}. Is Phantom or Solflare installed?`).toBe(
      "Could not connect: The app's signature request cannot be shown due to invalid formatting. Is Phantom or Solflare installed?",
    );
  });

  it('keeps messages without a period and accepts non-Error values', () => {
    expect(errorText(new Error('User rejected the request'))).toBe('User rejected the request');
    expect(errorText('no address... ')).toBe('no address');
  });
});
