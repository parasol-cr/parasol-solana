// Protection requests over HTTP (E1-S1, SPEC §5 "Create request", D7, D24).
// JSON carries money as decimal strings of USDC base units; inside, money is bigint.
import { checkRequestAccess, regionAllowed, validateExposure, validateRequestTerms, type AccessRules, type ActiveLimit } from '@parasol/core';
import {
  createRequest,
  listActiveLimitsByBuyer,
  listRequestsByStatus,
  withBuyerLock,
  type Db,
  type ProtectionRequestRecord,
} from '@parasol/db';
import { z } from 'zod';
import { accessConfig, attestationHash, verifyStellarSignature } from './config';
import { logEvent } from './log';
import { operatorWalletProblem } from './market-config';
import { isRetiredTemplate, OPEN_REQUEST_TEMPLATES, QUAKE_LIMITS, RAIN_LIMITS, REQUEST_TEMPLATES, tenthsText } from './request-templates';
import { MICRO_DEGREE_DECIMALS, formatScaled, parseScaled } from './units';
import { addressRule, isChainAddress } from './chain';

export type ApiResult = { status: number; body: unknown };

/** A broken market rule, already said in plain words; becomes a 400. */
class RuleError extends Error {}

const MICRO = 1_000_000n;

const baseUnits = z
  .string()
  .regex(/^\d+$/, 'must be a whole number of USDC base units written as a decimal string')
  .transform((s) => BigInt(s));

const degrees = (max: number) =>
  z
    .string()
    .regex(/^-?\d+(\.\d{1,6})?$/, 'must be a decimal number of degrees with at most 6 decimals')
    .transform((s) => Number(parseScaled(s, MICRO_DEGREE_DECIMALS, { allowNegative: true })))
    .refine((micro) => Math.abs(micro) <= max * Number(MICRO), `must be between -${max} and ${max} degrees`);

const unixSeconds = z.number().int('must be whole unix seconds').positive('must be a unix time in seconds');

export const createRequestBody = z
  .object({
    // The route checks that the buyer is the signed-in wallet (lib/wallet-session.ts, walletGate).
    buyer: z.string().refine((a) => isChainAddress(a), addressRule()),
    templateId: z.string().min(1, 'is required'),
    lat: degrees(90),
    lon: degrees(180),
    limit: baseUnits,
    minFill: baseUnits.optional(),
    maxRateBps: z.number().int('must be a whole number of basis points').min(1, 'must be at least 1 bps').max(10_000, 'must be at most 10,000 bps (100 % a year)'),
    termStart: unixSeconds,
    termEnd: unixSeconds,
    auctionEnd: unixSeconds,
    exposure: z
      .object({
        kind: z.enum(['home', 'farm', 'business'], 'must be home, farm or business'),
        declaredValue: baseUnits,
        // L1 attestation (SPEC §14, E9-S2): required above KYC_THRESHOLD, checked whenever sent.
        attestation: z
          .object({
            verifier: z.string().refine((a) => isChainAddress(a), addressRule()),
            level: z.literal(1, 'must be 1'),
            capValue: baseUnits,
            expiresAt: unixSeconds,
            sig: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, 'must be a base64 signature').max(200, 'is too long'),
          })
          .strict()
          .optional(),
      }),
    exposed: z.literal(true, 'confirm that you are exposed to this asset'),
    // Template unit, integer (SPEC §1): tenths of mm for rain, tenths of magnitude for quake. Checked per template below.
    threshold: z.unknown().optional(),
    // Buyer-set template parameters, checked per template below.
    params: z.unknown().optional(),
  })
  .strict();

const intIn = (what: string, min: number, max: number, fmt: (v: number) => string = String) =>
  z
    .number(`must be a number`)
    .int(`must be a whole number ${what}`)
    .min(min, `must be at least ${fmt(min)}`)
    .max(max, `must be at most ${fmt(max)}`);

/** Per-template threshold and parameters (SPEC §4). `params` are merged over the template's fixed ones. */
const TERMS: Record<string, z.ZodType<{ threshold?: number; params?: Record<string, number> }>> = {
  // Fixed parameters (D7 anti-manipulation defaults) and no threshold: the comparator is "intersects".
  'wildfire.perimeter': z
    .object({
      threshold: z.undefined('is not used for wildfire: the trigger is the perimeter reaching the circle'),
      params: z.undefined('cannot be set for wildfire: its radius, minimum area and ignition distance are fixed'),
    })
    .strict(),
  'rain.rolling_max': z
    .object({
      threshold: intIn(
        'of tenths of a millimetre (400.0 mm = 4000)',
        RAIN_LIMITS.thresholdTenths.min,
        RAIN_LIMITS.thresholdTenths.max,
        (v) => `${v} tenths (${tenthsText(v)} mm)`,
      ),
      params: z
        .object({ windowHours: intIn('of hours', RAIN_LIMITS.windowHours.min, RAIN_LIMITS.windowHours.max) }, 'must be { "windowHours": <hours> }')
        .strict(),
    })
    .strict(),
  'quake.magnitude_radius': z
    .object({
      threshold: intIn(
        'of tenths of magnitude (M7.0 = 70)',
        QUAKE_LIMITS.thresholdTenths.min,
        QUAKE_LIMITS.thresholdTenths.max,
        (v) => `${v} tenths (M${tenthsText(v)})`,
      ),
      params: z
        .object({ radiusKm: intIn('of kilometres', QUAKE_LIMITS.radiusKm.min, QUAKE_LIMITS.radiusKm.max) }, 'must be { "radiusKm": <km> }')
        .strict(),
    })
    .strict(),
};

export type CreateRequestBody = z.input<typeof createRequestBody>;

const badRequest = (error: string, issues?: { path: string; message: string }[]): ApiResult => ({
  status: 400,
  body: issues ? { error, issues } : { error },
});

// Core rule messages, said in plain words for the buyer.
function plainRule(templateId: string, message: string): string {
  if (message.startsWith('unknown template')) return "Unknown template.";
  if (message === 'term must be positive') return 'The term must end after it starts.';
  const wait = /^term must start at least (\d+) days after the auction ends$/.exec(message);
  if (wait?.[1] === '0') return 'The protection term cannot start before the auction ends.';
  if (wait) {
    return (
      `For ${templateId}, the protection term must start at least ${wait[1]} days after the auction ends. ` +
      'This waiting period stops anyone from buying protection against a fire that is already burning.'
    );
  }
  if (message === 'limit above the declared value of the exposed asset') {
    return 'The limit cannot be higher than the declared value of the asset you are exposed to.';
  }
  if (message === "this wallet's protections on this asset would exceed its declared value") {
    return 'Your open requests and active protections on this template within 100 m of this point, plus this limit, would exceed the declared value of the asset.';
  }
  if (message === 'declared value must be positive') return 'The declared value must be more than zero.';
  if (message === 'limit must be positive') return 'The limit must be more than zero.';
  if (message === 'location outside the allowed regions') return 'Parasol is not open for requests at this location yet.';
  if (message === 'limit above the identity threshold requires an attestation') {
    return 'A limit this large needs an exposure attestation from an approved verifier.';
  }
  if (message.startsWith('attestation') || message === 'amount above the attested cap value') {
    return `The exposure attestation was not accepted: ${message.replace('amount above', 'the limit is above')}.`;
  }
  return message;
}

/** `POST /api/requests`: validates, checks exposure against the wallet's active limits and stores an open request. */
export async function createRequestApi(
  db: Db,
  json: unknown,
  nowSeconds: number,
  // allowRetired: seeds a legacy request on a retired template (tests and fixtures only; the HTTP route never sets it).
  // demo: a demo request of the test view (D36); only the demo routes set it.
  opts: { replay?: boolean; demo?: boolean; access?: AccessRules; allowRetired?: boolean } = {},
): Promise<ApiResult> {
  const parsed = createRequestBody.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return badRequest(issues.map((i) => (i.path ? `${i.path} ${i.message}` : i.message)).join('; '), issues);
  }
  const b = parsed.data;
  const operator = operatorWalletProblem(b.buyer);
  if (operator) return badRequest(operator);

  if (isRetiredTemplate(b.templateId) && !opts.allowRetired) {
    // E10-S1: retired for new requests; existing protections on it keep their original terms.
    return badRequest(
      `This template is retired for new requests. Open templates: ${OPEN_REQUEST_TEMPLATES.map((t) => t.label).join(', ')}.`,
    );
  }

  try {
    validateRequestTerms(b.templateId, b.auctionEnd, b.termStart, b.termEnd);
  } catch (e) {
    return badRequest(plainRule(b.templateId, (e as Error).message));
  }
  const template = REQUEST_TEMPLATES[b.templateId];
  const termsSchema = TERMS[b.templateId];
  if (!template || !termsSchema) {
    return badRequest(`This template is not open for requests yet. Open templates: ${OPEN_REQUEST_TEMPLATES.map((t) => t.label).join(', ')}.`);
  }
  const terms = termsSchema.safeParse({ threshold: b.threshold, params: b.params });
  if (!terms.success) {
    const issues = terms.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return badRequest(`${template.label}: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`, issues);
  }
  const params = { ...template.params, ...terms.data.params };
  const threshold = terms.data.threshold;
  if (b.auctionEnd <= nowSeconds) return badRequest('The auction must end in the future.');

  const minFill = b.minFill ?? b.limit;
  if (minFill <= 0n || minFill > b.limit) return badRequest('The minimum fill must be more than zero and no higher than the limit.');

  // Region and identity flags (E9-S1, E9-S2): off unless configured, so the test network sees only L0.
  try {
    checkRequestAccess(
      opts.access ?? accessConfig(),
      { wallet: b.buyer, lonMicro: b.lon, latMicro: b.lat, limit: b.limit, attestation: b.exposure.attestation, now: nowSeconds },
      verifyStellarSignature,
    );
  } catch (e) {
    return badRequest(plainRule(b.templateId, (e as Error).message));
  }

  const point: [number, number] = [b.lon / Number(MICRO), b.lat / Number(MICRO)];
  // The exposure check reads this wallet's active limits; the lock keeps a concurrent request from
  // the same wallet from passing the same check before this one is stored (D24).
  let record: ProtectionRequestRecord;
  try {
    record = await withBuyerLock(db, b.buyer, async (tx) => {
      const active: ActiveLimit[] = (await listActiveLimitsByBuyer(tx, b.buyer)).map((a) => ({
        templateId: a.templateId,
        point: [a.lonMicro / Number(MICRO), a.latMicro / Number(MICRO)],
        limit: a.limit,
      }));
      try {
        validateExposure({ templateId: b.templateId, point, limit: b.limit, exposure: b.exposure }, active);
      } catch (e) {
        throw new RuleError(plainRule(b.templateId, (e as Error).message));
      }
      return createRequest(tx, {
        buyer: b.buyer,
        templateId: template.id,
        templateVersion: template.version,
        latMicro: b.lat,
        lonMicro: b.lon,
        params,
        ...(threshold !== undefined ? { threshold } : {}),
        limit: b.limit,
        minFill,
        maxRateBps: b.maxRateBps,
        termStart: b.termStart,
        termEnd: b.termEnd,
        auctionEnd: b.auctionEnd,
        // TODO(D21, E1-S3): create and fund the buyer's deposit escrow (limit × maxRateBps × termFraction)
        // through the EscrowPort, and store its contract id here before the request is shown as open.
        depositEscrowId: null,
        exposure: b.exposure,
        replay: opts.replay ?? false,
        demo: opts.demo ?? false,
      });
    });
  } catch (e) {
    if (e instanceof RuleError) return badRequest(e.message);
    throw e;
  }
  const att = record.exposure.attestation;
  logEvent('request.created', {
    protectionId: record.id,
    amount: record.limit,
    status: record.status,
    replay: record.replay,
    ...(att ? { attestationHash: attestationHash(record.buyer, att) } : {}),
  });
  return { status: 201, body: { request: toJson(record) } };
}

/** `GET /api/requests`: every open request. */
export async function listOpenRequestsApi(db: Db, access: AccessRules = accessConfig()): Promise<ApiResult> {
  // With a region filter on, markets outside it are hidden (SPEC §14).
  // Retired templates (E10-S1) stay readable by id but leave public discovery.
  const open = (await listRequestsByStatus(db, 'open')).filter(
    // Demo requests of the test view (D36) are reached from the demo panel only, never from public lists.
    (r) => regionAllowed(access, r.lonMicro, r.latMicro) && !isRetiredTemplate(r.templateId) && !r.demo,
  );
  return { status: 200, body: { requests: open.map(toJson) } };
}

/** JSON shape of a request: bigint as decimal strings, coordinates also as decimal degrees. */
export function toJson(r: ProtectionRequestRecord) {
  return {
    id: r.id.toString(),
    status: r.status,
    buyer: r.buyer,
    templateId: r.templateId,
    templateVersion: r.templateVersion,
    lat: formatScaled(BigInt(r.latMicro), MICRO_DEGREE_DECIMALS),
    lon: formatScaled(BigInt(r.lonMicro), MICRO_DEGREE_DECIMALS),
    latMicro: r.latMicro,
    lonMicro: r.lonMicro,
    params: r.params,
    ...(r.threshold !== undefined ? { threshold: r.threshold } : {}),
    limit: r.limit.toString(),
    minFill: r.minFill.toString(),
    maxRateBps: r.maxRateBps,
    termStart: r.termStart,
    termEnd: r.termEnd,
    auctionEnd: r.auctionEnd,
    depositEscrowId: r.depositEscrowId,
    exposure: {
      kind: r.exposure.kind,
      declaredValue: r.exposure.declaredValue.toString(),
      // Only the attestation's public terms and hash (SPEC §14); never documents.
      ...(r.exposure.attestation
        ? {
            attestation: {
              verifier: r.exposure.attestation.verifier,
              level: r.exposure.attestation.level,
              capValue: r.exposure.attestation.capValue.toString(),
              expiresAt: r.exposure.attestation.expiresAt,
              hash: attestationHash(r.buyer, r.exposure.attestation),
            },
          }
        : {}),
    },
    replay: r.replay,
    demo: r.demo,
  };
}
