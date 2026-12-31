CREATE TABLE "town_work_gifts" (
	"work" text NOT NULL,
	"round" integer NOT NULL,
	"character_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"way" text,
	"name" text NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	CONSTRAINT "town_work_gifts_work_round_character_id_pk" PRIMARY KEY("work","round","character_id")
);
--> statement-breakpoint
CREATE TABLE "town_works" (
	"work" text NOT NULL,
	"round" integer NOT NULL,
	"people" integer NOT NULL,
	"need" integer NOT NULL,
	"given" integer DEFAULT 0 NOT NULL,
	"since" integer NOT NULL,
	"paid_at" timestamp with time zone,
	"way" text,
	"from_step" integer,
	"until_step" integer,
	CONSTRAINT "town_works_work_round_pk" PRIMARY KEY("work","round")
);
--> statement-breakpoint
ALTER TABLE "town_work_gifts" ADD CONSTRAINT "town_work_gifts_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "town_work_gifts_character_idx" ON "town_work_gifts" USING btree ("character_id");