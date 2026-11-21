// Fetch reference fixtures from official public sources and store them with provenance (source URL, retrieval
// time in UTC, SHA-256 of the exact body). Run: `node scripts/fetch-fixtures.ts <mode>` (Node ≥ 22.18 strips types).
// Each mode lives in scripts/fixtures/<mode>.ts so the template adapters can be added independently.
import { fetchQuake } from './fixtures/quake.ts';
import { fetchRain } from './fixtures/rain.ts';
import { fetchWildfire } from './fixtures/wildfire.ts';

const MODES: Record<string, () => Promise<void>> = {
  wildfire: fetchWildfire,
  rain: fetchRain,
  quake: fetchQuake,
};

const mode = process.argv[2];
const run = mode ? MODES[mode] : undefined;
if (!run) {
  console.error(`usage: node scripts/fetch-fixtures.ts <${Object.keys(MODES).join('|')}>`);
  process.exit(2);
}
await run();
