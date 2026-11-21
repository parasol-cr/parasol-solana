// Downloads the reference fixtures with their provenance (D13, SPEC §10).
// Usage (Node >= 22.18 strips types natively): node scripts/fetch-fixtures.ts <mode>
// Modes: rain (ERA5 via Open-Meteo → data/era5/*.json).
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ERA5_SOURCE, era5ArchiveUrl, era5Sha256, parseOpenMeteoEra5,
  type Era5Fixture, type OpenMeteoHourlyResponse,
} from '../packages/resolver/src/rain.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Open-Meteo timestamps mark the end of each hour, so the last hour of a term ending at midnight
// is stamped 00:00 of the next day: endDate is the day after the term's last day.
const RAIN_FIXTURES = [
  { file: 'data/era5/liberia-2017.json', latitude: 10.59, longitude: -85.54, startDate: '2017-10-01', endDate: '2017-11-01', term: { startUtc: '2017-10-01T00:00:00.000Z', endUtc: '2017-11-01T00:00:00.000Z' } },
  { file: 'data/era5/tarrazu-2024.json', latitude: 9.66, longitude: -84.02, startDate: '2024-07-01', endDate: '2025-07-01', term: { startUtc: '2024-07-01T00:00:00.000Z', endUtc: '2025-07-01T00:00:00.000Z' } },
];

async function fetchRain(): Promise<void> {
  for (const f of RAIN_FIXTURES) {
    const sourceUrl = era5ArchiveUrl(f.latitude, f.longitude, f.startDate, f.endDate);
    const res = await fetch(sourceUrl);
    if (!res.ok) throw new Error(`${sourceUrl} → HTTP ${res.status}`);
    const retrievedAtUtc = new Date().toISOString();
    const body = (await res.json()) as OpenMeteoHourlyResponse;
    const response: OpenMeteoHourlyResponse = {
      latitude: body.latitude,
      longitude: body.longitude,
      elevation: body.elevation,
      utc_offset_seconds: body.utc_offset_seconds,
      timezone: body.timezone,
      hourly_units: { time: body.hourly_units.time, precipitation: body.hourly_units.precipitation },
      hourly: { time: body.hourly.time, precipitation: body.hourly.precipitation },
    };
    parseOpenMeteoEra5(response); // fail before writing anything malformed
    const fixture: Era5Fixture = {
      template: 'rain.rolling_max',
      source: { ...ERA5_SOURCE },
      sourceUrl,
      retrievedAtUtc,
      requested: { latitude: f.latitude, longitude: f.longitude, startDate: f.startDate, endDate: f.endDate },
      gridCell: { latitude: body.latitude, longitude: body.longitude, elevationM: body.elevation ?? null },
      term: f.term,
      sha256: era5Sha256(response.hourly),
      response,
    };
    const out = join(ROOT, f.file);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(fixture) + '\n', 'utf8');
    const missing = response.hourly.precipitation.filter((v) => v === null).length;
    console.log(`${f.file}: ${response.hourly.time.length} hours, ${missing} missing, grid ${body.latitude},${body.longitude}, sha256 ${fixture.sha256}`);
  }
}

const MODES: Record<string, () => Promise<void>> = { rain: fetchRain };

const mode = process.argv[2] ?? '';
const run = MODES[mode];
if (!run) {
  console.error(`usage: node scripts/fetch-fixtures.ts <${Object.keys(MODES).join('|')}>`);
  process.exit(1);
}
await run();
