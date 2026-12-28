CREATE TABLE "world_deeds" (
	"character_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"area_id" text NOT NULL,
	"kills" integer NOT NULL,
	"late" integer NOT NULL,
	CONSTRAINT "world_deeds_character_id_step_area_id_pk" PRIMARY KEY("character_id","step","area_id")
);
--> statement-breakpoint
CREATE TABLE "world_steps" (
	"floor" integer NOT NULL,
	"step" integer NOT NULL,
	"state" jsonb NOT NULL,
	CONSTRAINT "world_steps_floor_step_pk" PRIMARY KEY("floor","step")
);
--> statement-breakpoint
CREATE TABLE "world_thanks" (
	"character_id" uuid NOT NULL,
	"incident" text NOT NULL,
	"kills" integer NOT NULL,
	"claimed_at" timestamp with time zone,
	CONSTRAINT "world_thanks_character_id_incident_pk" PRIMARY KEY("character_id","incident")
);
--> statement-breakpoint
ALTER TABLE "world_deeds" ADD CONSTRAINT "world_deeds_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "world_thanks" ADD CONSTRAINT "world_thanks_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "world_deeds_step_idx" ON "world_deeds" USING btree ("step","area_id");