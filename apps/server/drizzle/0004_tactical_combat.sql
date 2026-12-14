CREATE TABLE "battle_participants" (
	"battle_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"unit_id" text NOT NULL,
	CONSTRAINT "battle_participants_battle_id_character_id_pk" PRIMARY KEY("battle_id","character_id")
);
--> statement-breakpoint
CREATE TABLE "battles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"party_id" uuid,
	"encounter_id" text NOT NULL,
	"rules_version" text NOT NULL,
	"init" jsonb NOT NULL,
	"commands" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"result" jsonb
);
--> statement-breakpoint
CREATE TABLE "parties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leader_character_id" uuid NOT NULL,
	"name" text NOT NULL,
	"floor" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'forming' NOT NULL,
	"tactics" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "party_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"party_id" uuid NOT NULL,
	"character_id" uuid,
	"npc_id" text,
	"role" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "party_members_one_kind" CHECK (("party_members"."character_id" IS NULL) <> ("party_members"."npc_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "battle_participants" ADD CONSTRAINT "battle_participants_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battle_participants" ADD CONSTRAINT "battle_participants_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battle_participants" ADD CONSTRAINT "battle_participants_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_leader_character_id_characters_id_fk" FOREIGN KEY ("leader_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_members" ADD CONSTRAINT "party_members_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "party_members" ADD CONSTRAINT "party_members_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "battle_participants_account_idx" ON "battle_participants" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "battle_participants_character_idx" ON "battle_participants" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "battles_status_idx" ON "battles" USING btree ("status","started_at");--> statement-breakpoint
CREATE INDEX "parties_status_idx" ON "parties" USING btree ("status");--> statement-breakpoint
CREATE INDEX "party_members_party_idx" ON "party_members" USING btree ("party_id");--> statement-breakpoint
CREATE UNIQUE INDEX "party_members_character_uq" ON "party_members" USING btree ("character_id") WHERE "party_members"."character_id" IS NOT NULL;