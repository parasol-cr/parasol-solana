CREATE TYPE "public"."dispute_status" AS ENUM('open', 'dismissed', 'upheld');--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"request_id" bigint NOT NULL,
	"text" text NOT NULL,
	"url" text,
	"file_sha256" text,
	"submitted_by" text,
	"status" "dispute_status" DEFAULT 'open' NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_request_id_outcomes_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."outcomes"("request_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "disputes_request_idx" ON "disputes" USING btree ("request_id");