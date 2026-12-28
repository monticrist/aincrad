CREATE TABLE "col_ledger" (
	"character_id" uuid NOT NULL,
	"day" date NOT NULL,
	"cause" text NOT NULL,
	"floor" integer NOT NULL,
	"amount" bigint NOT NULL,
	"times" integer NOT NULL,
	CONSTRAINT "col_ledger_character_id_day_cause_floor_pk" PRIMARY KEY("character_id","day","cause","floor")
);
--> statement-breakpoint
ALTER TABLE "col_ledger" ADD CONSTRAINT "col_ledger_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "col_ledger_day_idx" ON "col_ledger" USING btree ("day");--> statement-breakpoint
-- What everybody has as the ledger begins, so that its lines add up to the balance for them as well.
INSERT INTO "col_ledger" ("character_id", "day", "cause", "floor", "amount", "times")
SELECT "id", (now() AT TIME ZONE 'UTC')::date, 'opening', 0, "col", 1 FROM "characters" WHERE "status" = 'alive' AND "col" > 0;
