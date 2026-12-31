CREATE TABLE "account_days" (
	"account_id" uuid NOT NULL,
	"day" date NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "account_days_account_id_day_pk" PRIMARY KEY("account_id","day")
);
--> statement-breakpoint
CREATE TABLE "door_days" (
	"day" date NOT NULL,
	"door" text NOT NULL,
	"n" integer NOT NULL,
	CONSTRAINT "door_days_day_door_pk" PRIMARY KEY("day","door")
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "invite_code" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "invited_by" uuid;--> statement-breakpoint
ALTER TABLE "account_days" ADD CONSTRAINT "account_days_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_days_day_idx" ON "account_days" USING btree ("day");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_invited_by_accounts_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_invite_code_unique" UNIQUE("invite_code");