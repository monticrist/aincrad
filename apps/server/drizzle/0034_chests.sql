CREATE TABLE "character_chests" (
	"character_id" uuid NOT NULL,
	"chest_id" text NOT NULL,
	"state" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "character_chests_character_id_chest_id_pk" PRIMARY KEY("character_id","chest_id")
);
--> statement-breakpoint
ALTER TABLE "character_chests" ADD CONSTRAINT "character_chests_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;