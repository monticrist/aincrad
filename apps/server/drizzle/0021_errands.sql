-- Errands: small favours that are taken on once and asked for again and again (A49). What they want is counted in the pack.
CREATE TABLE "character_errands" (
  "character_id" uuid NOT NULL,
  "errand_id" text NOT NULL,
  "taken" boolean DEFAULT true NOT NULL,
  "visits" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "character_errands_character_id_errand_id_pk" PRIMARY KEY("character_id","errand_id")
);
--> statement-breakpoint
ALTER TABLE "character_errands" ADD CONSTRAINT "character_errands_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;
