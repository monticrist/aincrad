CREATE TABLE "party_letters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"party_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"role" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "seeking" jsonb;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "purpose" text DEFAULT 'hunt' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "entry" text DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "area_id" text;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "min_level" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ADD COLUMN "wanted" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "party_members" ADD COLUMN "fee" integer;--> statement-breakpoint
ALTER TABLE "party_letters" ADD CONSTRAINT "party_letters_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_letters" ADD CONSTRAINT "party_letters_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "party_letters_pair_uq" ON "party_letters" USING btree ("party_id","character_id");--> statement-breakpoint
CREATE INDEX "party_letters_character_idx" ON "party_letters" USING btree ("character_id");--> statement-breakpoint
-- Whoever was hired before fees were agreed on goes along for what it asked then (A53).
UPDATE "party_members" SET "fee" = CASE "npc_id"
	WHEN 'npc-tank-1' THEN 40 WHEN 'npc-tank-2' THEN 70 WHEN 'npc-striker-1' THEN 35
	WHEN 'npc-striker-2' THEN 60 WHEN 'npc-support-1' THEN 30 WHEN 'npc-support-2' THEN 55 ELSE 0 END
WHERE "npc_id" IS NOT NULL;--> statement-breakpoint
-- And whoever is in a party with a companion knows it.
INSERT INTO "account_knowledge" ("account_id", "fragment_id", "confidence", "observations", "source")
SELECT DISTINCT c."account_id", 'npc:' || n."npc_id" || ':met', 'verified', 1, 'party'
FROM "party_members" n JOIN "party_members" p ON p."party_id" = n."party_id" JOIN "characters" c ON c."id" = p."character_id"
WHERE n."npc_id" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Parties used to keep their dead. The lead goes to whoever has been in the party longest; a party of nobody alive ends (A57).
-- One that is fighting right now is put in order when its battle ends.
DELETE FROM "party_members" m USING "parties" p, "characters" c
WHERE p."id" = m."party_id" AND c."id" = m."character_id" AND p."status" = 'forming' AND c."status" = 'dead';--> statement-breakpoint
UPDATE "parties" p SET "leader_character_id" = (
	SELECT m."character_id" FROM "party_members" m WHERE m."party_id" = p."id" AND m."character_id" IS NOT NULL ORDER BY m."joined_at", m."id" LIMIT 1)
WHERE p."status" = 'forming'
	AND NOT EXISTS (SELECT 1 FROM "party_members" m WHERE m."party_id" = p."id" AND m."character_id" = p."leader_character_id")
	AND EXISTS (SELECT 1 FROM "party_members" m WHERE m."party_id" = p."id" AND m."character_id" IS NOT NULL);--> statement-breakpoint
UPDATE "parties" p SET "status" = 'disbanded'
WHERE p."status" = 'forming' AND NOT EXISTS (SELECT 1 FROM "party_members" m WHERE m."party_id" = p."id" AND m."character_id" IS NOT NULL);--> statement-breakpoint
DELETE FROM "party_members" m USING "parties" p WHERE p."id" = m."party_id" AND p."status" = 'disbanded';
