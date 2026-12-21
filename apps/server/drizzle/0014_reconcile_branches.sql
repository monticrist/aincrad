-- Remote progression saves may have skipped the earlier schema repair.
-- Apply only the final health formula in 0015 to avoid rounding HP twice.
-- 0010 and 0011 were timestamped before 0009. Drizzle skips both on a DB
-- already migrated through 0009. Leave newer installs and existing rows intact.
CREATE TABLE IF NOT EXISTS "character_origins" (
    "account_id" uuid PRIMARY KEY NOT NULL,
    "seed" integer NOT NULL,
    "version" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "character_origins_account_id_accounts_id_fk"
        FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE "raids" ADD COLUMN IF NOT EXISTS "plan" jsonb;

--> statement-breakpoint
ALTER TABLE "party_members" ADD COLUMN IF NOT EXISTS "field_duty" text;
