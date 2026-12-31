-- another of its kind comes after a great beast has fallen (A82): what was written down so far is all of the first ones
ALTER TABLE "field_beasts" ADD COLUMN "round" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "field_beast_meetings" ADD COLUMN "round" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "field_beast_hunters" ADD COLUMN "round" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "field_beasts" DROP CONSTRAINT "field_beasts_pkey";--> statement-breakpoint
ALTER TABLE "field_beasts" ADD CONSTRAINT "field_beasts_beast_round_pk" PRIMARY KEY("beast","round");--> statement-breakpoint
ALTER TABLE "field_beast_hunters" DROP CONSTRAINT "field_beast_hunters_character_id_beast_pk";--> statement-breakpoint
ALTER TABLE "field_beast_hunters" ADD CONSTRAINT "field_beast_hunters_character_id_beast_round_pk" PRIMARY KEY("character_id","beast","round");
