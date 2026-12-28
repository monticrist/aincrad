ALTER TABLE "auctions" ADD COLUMN "enhance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "enhance_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "enhance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "enhance_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_enhance_range" CHECK ("auctions"."enhance" >= 0 AND "auctions"."enhance" <= "auctions"."enhance_used");--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_enhance_range" CHECK ("inventory_items"."enhance" >= 0 AND "inventory_items"."enhance" <= "inventory_items"."enhance_used");