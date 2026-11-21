CREATE TYPE "public"."escrow_kind" AS ENUM('bid', 'deposit');--> statement-breakpoint
CREATE TYPE "public"."escrow_status" AS ENUM('created', 'funded', 'released_to_backer', 'paid_to_buyer');--> statement-breakpoint
CREATE TYPE "public"."exposure_kind" AS ENUM('home', 'farm', 'business');--> statement-breakpoint
CREATE TYPE "public"."protection_status" AS ENUM('active', 'triggered', 'expired', 'disputed');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('open', 'cleared', 'unfilled', 'cancelled');--> statement-breakpoint
CREATE TABLE "bids" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"request_id" bigint NOT NULL,
	"backer" text NOT NULL,
	"capacity" bigint NOT NULL,
	"rate_bps" bigint NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clearing_results" (
	"request_id" bigint PRIMARY KEY NOT NULL,
	"inputs" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escrows" (
	"contract_id" text PRIMARY KEY NOT NULL,
	"kind" "escrow_kind" NOT NULL,
	"request_id" bigint NOT NULL,
	"bid_id" bigint,
	"funder" text NOT NULL,
	"buyer" text NOT NULL,
	"resolver" text NOT NULL,
	"platform" text NOT NULL,
	"amount" bigint NOT NULL,
	"funded" bigint DEFAULT 0 NOT NULL,
	"status" "escrow_status" DEFAULT 'created' NOT NULL,
	"evidence_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outcomes" (
	"request_id" bigint PRIMARY KEY NOT NULL,
	"triggered" boolean NOT NULL,
	"observed_value" bigint,
	"window_start_utc" text,
	"window_end_utc" text,
	"evidence_ref" text NOT NULL,
	"data_version" text NOT NULL,
	"data_sha256" text NOT NULL,
	"retrieved_at_utc" text NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "protections" (
	"request_id" bigint PRIMARY KEY NOT NULL,
	"filled_limit" bigint NOT NULL,
	"clearing_rate_bps" bigint NOT NULL,
	"price" bigint NOT NULL,
	"status" "protection_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"buyer" text NOT NULL,
	"template_id" text NOT NULL,
	"template_version" integer NOT NULL,
	"lat_micro" integer NOT NULL,
	"lon_micro" integer NOT NULL,
	"params" jsonb NOT NULL,
	"threshold" bigint,
	"limit" bigint NOT NULL,
	"min_fill" bigint NOT NULL,
	"max_rate_bps" bigint NOT NULL,
	"term_start" timestamp with time zone NOT NULL,
	"term_end" timestamp with time zone NOT NULL,
	"auction_end" timestamp with time zone NOT NULL,
	"deposit_escrow_id" text NOT NULL,
	"exposure_kind" "exposure_kind" NOT NULL,
	"exposure_declared_value" bigint NOT NULL,
	"attestation_verifier" text,
	"attestation_level" integer,
	"attestation_cap_value" bigint,
	"attestation_expires_at" timestamp with time zone,
	"attestation_sig" text,
	"status" "request_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shares" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"request_id" bigint NOT NULL,
	"bid_id" bigint NOT NULL,
	"backer" text NOT NULL,
	"amount" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bids" ADD CONSTRAINT "bids_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clearing_results" ADD CONSTRAINT "clearing_results_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escrows" ADD CONSTRAINT "escrows_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escrows" ADD CONSTRAINT "escrows_bid_id_bids_id_fk" FOREIGN KEY ("bid_id") REFERENCES "public"."bids"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outcomes" ADD CONSTRAINT "outcomes_request_id_protections_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."protections"("request_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "protections" ADD CONSTRAINT "protections_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_request_id_protections_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."protections"("request_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_bid_id_bids_id_fk" FOREIGN KEY ("bid_id") REFERENCES "public"."bids"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bids_request_idx" ON "bids" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "escrows_request_idx" ON "escrows" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "escrows_bid_uq" ON "escrows" USING btree ("bid_id");--> statement-breakpoint
CREATE INDEX "requests_buyer_template_idx" ON "requests" USING btree ("buyer","template_id");--> statement-breakpoint
CREATE INDEX "requests_status_idx" ON "requests" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "shares_request_bid_uq" ON "shares" USING btree ("request_id","bid_id");