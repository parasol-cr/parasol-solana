// Application state in Postgres via Drizzle (D26), following the SPEC §3 domain model.
// Money lives on chain; these tables only hold what the app needs to show and resume the market.
//
// Column rules (SPEC §1 invariant 2, D26):
// - money (USDC base units) is `bigint` read as JS bigint;
// - rates (bps) and measured values are `bigint` read as JS number (always integers);
// - coordinates are int32 micro-degrees, as on chain;
// - instants are `timestamptz` (stored in UTC); evidence time strings from the resolver are kept verbatim.
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

const money = (name: string) => bigint(name, { mode: 'bigint' });
const intNumber = (name: string) => bigint(name, { mode: 'number' });
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => instant('created_at').notNull().defaultNow();
const updatedAt = () =>
  instant('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`);

export const requestStatus = pgEnum('request_status', ['open', 'cleared', 'unfilled', 'cancelled']);
export const exposureKind = pgEnum('exposure_kind', ['home', 'farm', 'business']);
export const protectionStatus = pgEnum('protection_status', ['active', 'triggered', 'expired', 'disputed']);
export const escrowKind = pgEnum('escrow_kind', ['bid', 'deposit']);
// Same values as `EscrowState['status']` in @parasol/core.
// 'released_to_backer' and 'paid_to_buyer' come from the first schema and are no longer written.
export const escrowStatus = pgEnum('escrow_status', [
  'created',
  'funded',
  'released_to_backer',
  'paid_to_buyer',
  'disputed',
  'released',
  'resolved',
]);
export const arbiterActionStatus = pgEnum('arbiter_action_status', ['pending', 'submitted', 'cancelled']);

/** `ProtectionRequest` (SPEC §3). */
export const requests = pgTable(
  'requests',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    buyer: text('buyer').notNull(),
    templateId: text('template_id').notNull(),
    templateVersion: integer('template_version').notNull(),
    latMicro: integer('lat_micro').notNull(),
    lonMicro: integer('lon_micro').notNull(),
    params: jsonb('params').$type<Record<string, number>>().notNull(),
    threshold: intNumber('threshold'), // template unit; null for 'true' comparators
    limit: money('limit').notNull(),
    minFill: money('min_fill').notNull(),
    maxRateBps: intNumber('max_rate_bps').notNull(),
    termStart: instant('term_start').notNull(),
    termEnd: instant('term_end').notNull(),
    auctionEnd: instant('auction_end').notNull(),
    // Trustless Work contract id (D21). Null until the deposit escrow flow lands (E1-S3); SPEC §3 types it as a string.
    depositEscrowId: text('deposit_escrow_id'),
    exposureKind: exposureKind('exposure_kind').notNull(),
    exposureDeclaredValue: money('exposure_declared_value').notNull(), // limit ≤ declaredValue (D24)
    // Optional L1 attestation (SPEC §14); all set or all null.
    attestationVerifier: text('attestation_verifier'),
    attestationLevel: integer('attestation_level'),
    attestationCapValue: money('attestation_cap_value'),
    attestationExpiresAt: instant('attestation_expires_at'),
    attestationSig: text('attestation_sig'),
    status: requestStatus('status').notNull().default('open'),
    // Created while the test-network demo clock was on (D29): a replay of a past event, not a live request.
    replay: boolean('replay').notNull().default(false),
    // A demo request of the test view (D36): demo counterparties and the demo arbiter may act on it; never listed in the commercial view.
    demo: boolean('demo').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('requests_buyer_template_idx').on(t.buyer, t.templateId), index('requests_status_idx').on(t.status)],
);

/** `Bid` (SPEC §3). Immutable once placed: capacity is locked in its own escrow (D19). */
export const bids = pgTable(
  'bids',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    requestId: bigint('request_id', { mode: 'bigint' })
      .notNull()
      .references(() => requests.id),
    backer: text('backer').notNull(),
    capacity: money('capacity').notNull(),
    rateBps: intNumber('rate_bps').notNull(),
    placedAt: instant('placed_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('bids_request_idx').on(t.requestId)],
);

/** `Protection` (SPEC §3), one per cleared request. Shares and outcome live in their own tables. */
export const protections = pgTable('protections', {
  requestId: bigint('request_id', { mode: 'bigint' })
    .primaryKey()
    .references(() => requests.id),
  filledLimit: money('filled_limit').notNull(),
  clearingRateBps: intNumber('clearing_rate_bps').notNull(),
  price: money('price').notNull(),
  status: protectionStatus('status').notNull().default('active'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** `Protection.shares[]`: each accepted bid's share of the filled limit. */
export const shares = pgTable(
  'shares',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    requestId: bigint('request_id', { mode: 'bigint' })
      .notNull()
      .references(() => protections.requestId),
    bidId: bigint('bid_id', { mode: 'bigint' })
      .notNull()
      .references(() => bids.id),
    backer: text('backer').notNull(),
    amount: money('amount').notNull(),
  },
  (t) => [uniqueIndex('shares_request_bid_uq').on(t.requestId, t.bidId)],
);

/** Trustless Work escrows: one per bid (D19) and one buyer deposit per request (D21). */
export const escrows = pgTable(
  'escrows',
  {
    contractId: text('contract_id').primaryKey(), // Trustless Work contract id
    kind: escrowKind('kind').notNull(),
    requestId: bigint('request_id', { mode: 'bigint' })
      .notNull()
      .references(() => requests.id),
    bidId: bigint('bid_id', { mode: 'bigint' }).references(() => bids.id), // set for kind 'bid'
    funder: text('funder').notNull(), // backer for 'bid', buyer for 'deposit'
    buyer: text('buyer').notNull(),
    resolver: text('resolver').notNull(),
    platform: text('platform').notNull(),
    amount: money('amount').notNull(),
    funded: money('funded').notNull().default(sql`0`),
    status: escrowStatus('status').notNull().default('created'),
    evidenceRef: text('evidence_ref'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('escrows_request_idx').on(t.requestId), uniqueIndex('escrows_bid_uq').on(t.bidId)],
);

/** Clearing inputs and result, hashed so anyone can recompute it (SPEC §1 invariant 6). */
export const clearingResults = pgTable('clearing_results', {
  requestId: bigint('request_id', { mode: 'bigint' })
    .primaryKey()
    .references(() => requests.id),
  inputs: jsonb('inputs').notNull(),
  result: jsonb('result').notNull(),
  sha256: text('sha256').notNull(), // hex SHA-256 of the canonical JSON of { inputs, result }
  createdAt: createdAt(),
});

/** `Outcome` (SPEC §3) posted by the resolver for a protection. Immutable evidence. */
export const outcomes = pgTable('outcomes', {
  requestId: bigint('request_id', { mode: 'bigint' })
    .primaryKey()
    .references(() => protections.requestId),
  triggered: boolean('triggered').notNull(),
  observedValue: intNumber('observed_value'), // template unit; null for 'intersects'
  windowStartUtc: text('window_start_utc'),
  windowEndUtc: text('window_end_utc'),
  evidenceRef: text('evidence_ref').notNull(),
  dataVersion: text('data_version').notNull(),
  dataSha256: text('data_sha256').notNull(),
  retrievedAtUtc: text('retrieved_at_utc').notNull(),
  postedAt: instant('posted_at').notNull(),
  // End of the dispute window, fixed when the outcome is posted (DISPUTE_WINDOW_SECONDS at that time).
  disputeWindowEndsAt: instant('dispute_window_ends_at'),
  createdAt: createdAt(),
});

/**
 * A resolution waiting for the arbiter's signature in their own wallet (D22): the resolver has opened the
 * dispute; the arbiter signs `distributions` on /ops/arbiter. One per escrow and purpose.
 */
export const arbiterActions = pgTable(
  'arbiter_actions',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    requestId: bigint('request_id', { mode: 'bigint' })
      .notNull()
      .references(() => requests.id),
    escrowId: text('escrow_id')
      .notNull()
      .references(() => escrows.contractId),
    purpose: text('purpose').notNull(), // e.g. 'deposit_split' (D21), 'payout' (§7)
    // Gross amounts, USDC base units as decimal strings: [{ to, amount }].
    distributions: jsonb('distributions').$type<{ to: string; amount: string }[]>().notNull(),
    evidenceRef: text('evidence_ref').notNull(),
    status: arbiterActionStatus('status').notNull().default('pending'),
    txHash: text('tx_hash'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    submittedAt: instant('submitted_at'),
  },
  (t) => [
    uniqueIndex('arbiter_actions_escrow_purpose_uq').on(t.escrowId, t.purpose),
    index('arbiter_actions_status_idx').on(t.status),
    // At most one pending action per escrow: a resolution empties the escrow.
    uniqueIndex('arbiter_actions_pending_escrow_uq').on(t.escrowId).where(sql`${t.status} = 'pending'`),
  ],
);

/**
 * Small app-wide settings by key (e.g. 'demo_clock', D29). Values are JSON; numbers in them are integers.
 * Never secrets: anything here can be shown on a page.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: updatedAt(),
});

export const disputeStatus = pgEnum('dispute_status', ['open', 'dismissed', 'upheld']);

/**
 * A challenge to a posted outcome during the dispute window (E4-S4, SPEC §7). Anyone may file one with
 * counter-evidence: text plus a URL and/or the SHA-256 of a file (files themselves are never stored).
 * While any challenge is open, settlement waits for the arbiter's decision: 'dismissed' (the outcome
 * stands) or 'upheld' (the outcome is overturned).
 */
export const disputes = pgTable(
  'disputes',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    requestId: bigint('request_id', { mode: 'bigint' })
      .notNull()
      .references(() => outcomes.requestId),
    text: text('text').notNull(),
    url: text('url'),
    fileSha256: text('file_sha256'),
    submittedBy: text('submitted_by'), // optional Stellar address the challenger gives; not verified
    status: disputeStatus('status').notNull().default('open'),
    submittedAt: instant('submitted_at').notNull(),
    resolvedAt: instant('resolved_at'),
    createdAt: createdAt(),
  },
  (t) => [index('disputes_request_idx').on(t.requestId)],
);
