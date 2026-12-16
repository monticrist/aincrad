CREATE TABLE "character_origins" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"seed" integer NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_origins" ADD CONSTRAINT "character_origins_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;