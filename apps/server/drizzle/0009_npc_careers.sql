CREATE TABLE "npc_careers" (
  "npc_id" text PRIMARY KEY NOT NULL,
  "career" jsonb NOT NULL,
  "next_at" timestamp with time zone NOT NULL,
  "updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "npc_careers_next_idx" ON "npc_careers" USING btree ("next_at");
