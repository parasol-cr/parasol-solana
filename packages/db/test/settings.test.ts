// The demo clock setting (D29) and the replay flag on requests.
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/schema';
import { createRequest, getDemoClockSetting, getRequest, setDemoClockSetting, type Db, type NewProtectionRequest } from '../src/repo';

let db: Db;

beforeAll(async () => {
  const client = new PGlite();
  const pg = drizzle(client, { schema });
  await migrate(pg, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  db = pg;
}, 60_000);

const request = (over: Partial<NewProtectionRequest> = {}): NewProtectionRequest => ({
  buyer: 'GBUYER',
  templateId: 'wildfire.perimeter',
  templateVersion: 1,
  latMicro: 34_045_000,
  lonMicro: -118_535_000,
  params: { radiusM: 100 },
  limit: 1_000_000n,
  minFill: 1_000_000n,
  maxRateBps: 500,
  termStart: 1_719_792_000,
  termEnd: 1_751_241_600,
  auctionEnd: 1_717_977_600,
  depositEscrowId: null,
  exposure: { kind: 'home', declaredValue: 5_000_000n },
  ...over,
});

describe('demo clock setting (D29)', () => {
  it('is off with no offset until something is stored, then round-trips and overwrites', async () => {
    expect(await getDemoClockSetting(db)).toEqual({ enabled: false, offsetSeconds: 0 });
    const on = await setDemoClockSetting(db, { enabled: true, offsetSeconds: -77_760_000 });
    expect(on).toMatchObject({ enabled: true, offsetSeconds: -77_760_000 });
    expect(typeof on.updatedAt).toBe('number');
    expect(await getDemoClockSetting(db)).toMatchObject({ enabled: true, offsetSeconds: -77_760_000 });
    await setDemoClockSetting(db, { enabled: false, offsetSeconds: -77_760_000 });
    expect(await getDemoClockSetting(db)).toMatchObject({ enabled: false, offsetSeconds: -77_760_000 });
  });

  it('refuses a non-integer offset', async () => {
    await expect(setDemoClockSetting(db, { enabled: true, offsetSeconds: 1.5 })).rejects.toThrow(/integer/);
  });
});

describe('requests.replay', () => {
  it('defaults to false and stores true when asked', async () => {
    const live = await createRequest(db, request());
    const replay = await createRequest(db, request({ replay: true }));
    expect(live.replay).toBe(false);
    expect((await getRequest(db, replay.id))?.replay).toBe(true);
  });
});
