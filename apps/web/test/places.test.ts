import { describe, expect, it } from 'vitest';
import { placeName } from '../lib/places';
import { SPECS } from '../lib/sample-market';

describe('place names for known points', () => {
  it('names every sample market point by its place', () => {
    for (const s of SPECS) expect(placeName(s.lat, s.lon)?.split(',')[0]).toBe(s.place);
  });

  it('names the replay and demo points', () => {
    expect(placeName('9.66', '-84.02')).toBe('Tarrazú, Costa Rica');
    expect(placeName('9.660000', '-84.020000')).toBe('Tarrazú, Costa Rica');
    expect(placeName('34.0459', '-118.5265')).toBe('Pacific Palisades, California');
    expect(placeName('10.15', '-85.45')).toBe('Nicoya, Costa Rica');
    expect(placeName(10.59, -85.54)).toBe('Guanacaste, Costa Rica');
  });

  it('leaves unknown or invalid points unnamed', () => {
    expect(placeName('0', '0')).toBeNull();
    expect(placeName('9.80', '-84.02')).toBeNull(); // ~16 km from Tarrazú
    expect(placeName('abc', '1')).toBeNull();
  });
});
