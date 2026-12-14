ALTER TABLE "auctions" ADD COLUMN "durability" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "durability" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_durability_range" CHECK ("auctions"."durability" BETWEEN 0 AND 100);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_durability_range" CHECK ("inventory_items"."durability" BETWEEN 0 AND 100);