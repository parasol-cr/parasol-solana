// E5-S2: the public recompute (@parasol/core/recompute) must hash and split exactly as the server does
// (@parasol/db canonical JSON, the web app's D21 deposit split), or published clearings would not match.
import { clearingSha256, depositSplit as coreSplit, canonicalJson as coreCanonical } from '@parasol/core/recompute';
import { canonicalJson as dbCanonical, sha256Hex } from '@parasol/db';
import { describe, expect, it } from 'vitest';
import { depositSplit as webSplit } from '../lib/auction-api';

describe('recompute parity with the server', () => {
  const shares = [
    { backer: 'B1', bidId: 1n, amount: 60_000_000n },
    { backer: 'B2', bidId: 2n, amount: 40_000_000n },
  ];
  it('the deposit split is the same', () => {
    for (const [price, deposit, fee] of [[3_989_041n, 9_972_602n, 500], [4_000_000n, 10_000_000n, 500], [5n, 5n, 0]] as const) {
      expect(coreSplit(price, deposit, shares, fee, 'P', 'BUY')).toEqual(webSplit(price, deposit, shares, fee, 'P', 'BUY'));
    }
  });
  it('the canonical JSON and its hash are the same', () => {
    const inputs = { requestId: 34n, bids: [{ id: 1n, capacity: 6n, x: undefined }], z: 'a', a: 1 };
    const result = { status: 'cleared', shares };
    expect(coreCanonical({ inputs, result })).toBe(dbCanonical({ inputs, result }));
    expect(clearingSha256(inputs, result)).toBe(sha256Hex(dbCanonical({ inputs, result })));
  });
});
