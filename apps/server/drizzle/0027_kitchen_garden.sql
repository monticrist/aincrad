CREATE TABLE "garden_plots" (
	"character_id" uuid NOT NULL,
	"bed" integer NOT NULL,
	"crop" text NOT NULL,
	"sown_at" timestamp with time zone NOT NULL,
	"ready_at" timestamp with time zone NOT NULL,
	CONSTRAINT "garden_plots_character_id_bed_pk" PRIMARY KEY("character_id","bed"),
	CONSTRAINT "garden_bed_range" CHECK ("garden_plots"."bed" BETWEEN 0 AND 11)
);
--> statement-breakpoint
ALTER TABLE "garden_plots" ADD CONSTRAINT "garden_plots_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;