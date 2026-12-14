CREATE TABLE "auctions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_character_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"start_price" integer NOT NULL,
	"buyout_price" integer,
	"current_bid" integer,
	"bidder_character_id" uuid,
	"bids" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "auctions_qty_positive" CHECK ("auctions"."quantity" > 0),
	CONSTRAINT "auctions_prices" CHECK ("auctions"."start_price" > 0 AND ("auctions"."buyout_price" IS NULL OR "auctions"."buyout_price" >= "auctions"."start_price"))
);
--> statement-breakpoint
CREATE TABLE "info_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_account_id" uuid NOT NULL,
	"subject_kind" text NOT NULL,
	"subject_id" text NOT NULL,
	"fragments" jsonb NOT NULL,
	"price" integer NOT NULL,
	"sales" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "info_price_positive" CHECK ("info_listings"."price" > 0)
);
--> statement-breakpoint
CREATE TABLE "info_purchases" (
	"listing_id" uuid NOT NULL,
	"buyer_account_id" uuid NOT NULL,
	"price" integer NOT NULL,
	"new_fragments" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "info_purchases_listing_id_buyer_account_id_pk" PRIMARY KEY("listing_id","buyer_account_id")
);
--> statement-breakpoint
ALTER TABLE "account_knowledge" ADD COLUMN "observations" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "account_knowledge" ADD COLUMN "changed_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "knowledge_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_seller_character_id_characters_id_fk" FOREIGN KEY ("seller_character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_bidder_character_id_characters_id_fk" FOREIGN KEY ("bidder_character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "info_listings" ADD CONSTRAINT "info_listings_seller_account_id_accounts_id_fk" FOREIGN KEY ("seller_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "info_purchases" ADD CONSTRAINT "info_purchases_listing_id_info_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."info_listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "info_purchases" ADD CONSTRAINT "info_purchases_buyer_account_id_accounts_id_fk" FOREIGN KEY ("buyer_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auctions_open_idx" ON "auctions" USING btree ("status","ends_at");--> statement-breakpoint
CREATE INDEX "auctions_seller_idx" ON "auctions" USING btree ("seller_character_id");--> statement-breakpoint
CREATE INDEX "info_listings_open_idx" ON "info_listings" USING btree ("status");--> statement-breakpoint
ALTER TABLE "account_knowledge" ADD CONSTRAINT "knowledge_obs_positive" CHECK ("account_knowledge"."observations" > 0);