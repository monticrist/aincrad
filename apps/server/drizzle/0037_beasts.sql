CREATE TABLE "field_beast_hunters" (
	"character_id" uuid NOT NULL,
	"beast" text NOT NULL,
	"seeking" boolean DEFAULT false NOT NULL,
	"thanked_at" timestamp with time zone,
	CONSTRAINT "field_beast_hunters_character_id_beast_pk" PRIMARY KEY("character_id","beast")
);
--> statement-breakpoint
CREATE TABLE "field_beast_meetings" (
	"beast" text NOT NULL,
	"character_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"stage" integer NOT NULL,
	"won" boolean NOT NULL,
	"area_id" text NOT NULL,
	"name" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "field_beast_meetings_beast_character_id_step_pk" PRIMARY KEY("beast","character_id","step")
);
--> statement-breakpoint
CREATE TABLE "field_beasts" (
	"beast" text PRIMARY KEY NOT NULL,
	"wounds" integer DEFAULT 0 NOT NULL,
	"fallen_at" timestamp with time zone,
	"area_id" text
);
--> statement-breakpoint
ALTER TABLE "field_beast_hunters" ADD CONSTRAINT "field_beast_hunters_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_beast_meetings" ADD CONSTRAINT "field_beast_meetings_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "field_beast_meetings_character_idx" ON "field_beast_meetings" USING btree ("character_id");