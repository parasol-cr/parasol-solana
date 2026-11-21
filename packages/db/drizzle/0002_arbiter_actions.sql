CREATE TYPE "public"."arbiter_action_status" AS ENUM('pending', 'submitted', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."escrow_status" ADD VALUE 'disputed';--> statement-breakpoint
ALTER TYPE "public"."escrow_status" ADD VALUE 'released';--> statement-breakpoint
ALTER TYPE "public"."escrow_status" ADD VALUE 'resolved';--> statement-breakpoint
CREATE TABLE "arbiter_actions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"request_id" bigint NOT NULL,
	"escrow_id" text NOT NULL,
	"purpose" text NOT NULL,
	"distributions" jsonb NOT NULL,
	"evidence_ref" text NOT NULL,
	"status" "arbiter_action_status" DEFAULT 'pending' NOT NULL,
	"tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "arbiter_actions" ADD CONSTRAINT "arbiter_actions_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arbiter_actions" ADD CONSTRAINT "arbiter_actions_escrow_id_escrows_contract_id_fk" FOREIGN KEY ("escrow_id") REFERENCES "public"."escrows"("contract_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "arbiter_actions_escrow_purpose_uq" ON "arbiter_actions" USING btree ("escrow_id","purpose");--> statement-breakpoint
CREATE INDEX "arbiter_actions_status_idx" ON "arbiter_actions" USING btree ("status");