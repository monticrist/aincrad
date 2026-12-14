CREATE TABLE "character_deaths" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"area_id" text,
	"cause" jsonb NOT NULL,
	"lost" jsonb NOT NULL,
	"final_log" jsonb NOT NULL,
	"died_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"stackable" boolean NOT NULL,
	"equipped_slot" text,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_qty_positive" CHECK ("inventory_items"."quantity" > 0),
	CONSTRAINT "inventory_nonstack_single" CHECK ("inventory_items"."stackable" OR "inventory_items"."quantity" = 1)
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "state" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "hunting_policy" jsonb;--> statement-breakpoint
ALTER TABLE "characters" ADD COLUMN "death_acknowledged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "character_deaths" ADD CONSTRAINT "character_deaths_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_deaths" ADD CONSTRAINT "character_deaths_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "character_deaths_account_idx" ON "character_deaths" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "inventory_char_idx" ON "inventory_items" USING btree ("character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_stack_unique" ON "inventory_items" USING btree ("character_id","item_id") WHERE stackable;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_equipped_unique" ON "inventory_items" USING btree ("character_id","equipped_slot") WHERE equipped_slot IS NOT NULL;