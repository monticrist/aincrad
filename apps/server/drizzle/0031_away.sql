CREATE TABLE "absences" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"from_at" timestamp with time zone NOT NULL,
	"back_at" timestamp with time zone,
	"sums" jsonb NOT NULL,
	"ending" jsonb,
	"peril" double precision DEFAULT 0 NOT NULL,
	"moment" jsonb
);
--> statement-breakpoint
ALTER TABLE "absences" ADD CONSTRAINT "absences_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;