ALTER TABLE "party_members" ADD COLUMN "seeks_last" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE TABLE "first_discoveries" (
	"fragment_id" text PRIMARY KEY NOT NULL,
	"floor" integer NOT NULL,
	"character_id" uuid NOT NULL,
	"found_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "climb_merits" (
	"floor" integer NOT NULL,
	"character_id" uuid NOT NULL,
	"discoveries" integer DEFAULT 0 NOT NULL,
	"raid_points" integer DEFAULT 0 NOT NULL,
	"raids" integer DEFAULT 0 NOT NULL,
	"cleared" boolean DEFAULT false NOT NULL,
	"last_attack" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "climb_merits_floor_character_id_pk" PRIMARY KEY("floor","character_id")
);
--> statement-breakpoint
CREATE TABLE "floor_clears" (
	"floor" integer PRIMARY KEY NOT NULL,
	"battle_id" uuid,
	"cleared_at" timestamp with time zone NOT NULL,
	"record" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "first_discoveries" ADD CONSTRAINT "first_discoveries_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "climb_merits" ADD CONSTRAINT "climb_merits_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "floor_clears" ADD CONSTRAINT "floor_clears_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Facts recorded before this counted for nobody: they are not up for discovery again.
INSERT INTO "first_discoveries" ("fragment_id", "floor", "character_id", "found_at")
SELECT DISTINCT ON (k."fragment_id") k."fragment_id", 0, c."id", k."acquired_at"
FROM "account_knowledge" k JOIN "characters" c ON c."account_id" = k."account_id"
ORDER BY k."fragment_id", k."acquired_at", c."created_at";
