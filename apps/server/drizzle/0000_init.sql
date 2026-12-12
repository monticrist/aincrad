CREATE TABLE "account_knowledge" (
	"account_id" uuid NOT NULL,
	"fragment_id" text NOT NULL,
	"confidence" text NOT NULL,
	"source" text NOT NULL,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_knowledge_account_id_fragment_id_pk" PRIMARY KEY("account_id","fragment_id")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"display_name" text NOT NULL,
	"email" text,
	"role" text DEFAULT 'player' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activities" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"params" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"checkpoint_at" timestamp with time zone NOT NULL,
	"rng_state" bigint NOT NULL,
	"totals" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" uuid,
	"action" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_identities" (
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_identities_provider_subject_pk" PRIMARY KEY("provider","subject")
);
--> statement-breakpoint
CREATE TABLE "character_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"character_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "character_skills" (
	"character_id" uuid NOT NULL,
	"skill_id" text NOT NULL,
	"proficiency" double precision DEFAULT 0 NOT NULL,
	"slot" integer,
	"recent_use" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "character_skills_character_id_skill_id_pk" PRIMARY KEY("character_id","skill_id"),
	CONSTRAINT "character_skills_prof_range" CHECK ("character_skills"."proficiency" >= 0 AND "character_skills"."proficiency" <= 1000)
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'alive' NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"hp" integer NOT NULL,
	"max_hp" integer NOT NULL,
	"col" integer DEFAULT 0 NOT NULL,
	"floor" integer DEFAULT 1 NOT NULL,
	"attributes" jsonb NOT NULL,
	"starting_weapon" text NOT NULL,
	"rng_seed" integer NOT NULL,
	"died_at" timestamp with time zone,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "characters_hp_range" CHECK ("characters"."hp" >= 0 AND "characters"."hp" <= "characters"."max_hp"),
	CONSTRAINT "characters_col_nonneg" CHECK ("characters"."col" >= 0),
	CONSTRAINT "characters_dead_has_time" CHECK (("characters"."status" = 'dead') = ("characters"."died_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "level_up_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"level" integer NOT NULL,
	"options" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"chosen_index" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "world_floors" (
	"floor" integer PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"opened_at" timestamp with time zone,
	"boss_defeated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "account_knowledge" ADD CONSTRAINT "account_knowledge_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_events" ADD CONSTRAINT "character_events_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_skills" ADD CONSTRAINT "character_skills_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "level_up_choices" ADD CONSTRAINT "level_up_choices_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_checkpoint_idx" ON "activities" USING btree ("checkpoint_at");--> statement-breakpoint
CREATE INDEX "audit_log_account_idx" ON "audit_log" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "auth_identities_account_idx" ON "auth_identities" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "character_events_char_idx" ON "character_events" USING btree ("character_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "character_skills_slot_unique" ON "character_skills" USING btree ("character_id","slot") WHERE slot IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "characters_one_living_per_account" ON "characters" USING btree ("account_id") WHERE status = 'alive';--> statement-breakpoint
CREATE UNIQUE INDEX "characters_living_name_ci" ON "characters" USING btree (lower("name")) WHERE status = 'alive';--> statement-breakpoint
CREATE INDEX "characters_account_idx" ON "characters" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "level_up_choices_char_level" ON "level_up_choices" USING btree ("character_id","level");--> statement-breakpoint
CREATE INDEX "sessions_account_idx" ON "sessions" USING btree ("account_id");