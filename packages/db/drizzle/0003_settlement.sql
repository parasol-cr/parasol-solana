ALTER TABLE "arbiter_actions" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outcomes" ADD COLUMN "dispute_window_ends_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "arbiter_actions_pending_escrow_uq" ON "arbiter_actions" USING btree ("escrow_id") WHERE "arbiter_actions"."status" = 'pending';