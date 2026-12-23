-- Quests that move on by themselves, are come upon rather than listed, and can be told to others (A46).
ALTER TABLE "accounts" ADD COLUMN "quests_seen_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "character_quests"
  ADD COLUMN "step_at" timestamp with time zone DEFAULT now() NOT NULL,
  ADD COLUMN "have" integer DEFAULT 0 NOT NULL,
  ADD COLUMN "seeking" boolean DEFAULT false NOT NULL,
  ADD COLUMN "opened" jsonb DEFAULT '[]'::jsonb NOT NULL,
  ADD COLUMN "read" integer DEFAULT 0 NOT NULL,
  ADD COLUMN "ending" text;
--> statement-breakpoint
CREATE TABLE "quest_notices" (
  "fragment_id" text PRIMARY KEY NOT NULL,
  "quest_id" text NOT NULL,
  "author" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "quest_notices_quest_idx" ON "quest_notices" ("quest_id");
