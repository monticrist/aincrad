DROP INDEX "level_up_choices_char_level";--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "ways" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "level_up_choices" ADD COLUMN "kind" text DEFAULT 'growth' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "level_up_choices_char_level" ON "level_up_choices" USING btree ("character_id","level","kind");--> statement-breakpoint
-- A67: the living choose their ways of fighting for the levels they have already reached (2, 5, … 26). The options are drawn when
-- they are looked at. Levels that brought a package of attributes keep it, resolved or not; the ways add none for them.
INSERT INTO "level_up_choices" ("character_id", "level", "kind", "options")
SELECT c."id", l, 'way', '[]'::jsonb FROM "characters" c CROSS JOIN LATERAL generate_series(2, LEAST(c."level", 26), 3) AS l
WHERE c."status" = 'alive'
ON CONFLICT DO NOTHING;
