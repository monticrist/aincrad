-- Climbing is not scored: who found something first and who has most points are no longer kept (A39).
DROP TABLE IF EXISTS "first_discoveries";
--> statement-breakpoint
DROP TABLE IF EXISTS "climb_merits";
--> statement-breakpoint
-- The boss room is booked by the slot, one raid at a time (A41).
ALTER TABLE "raids" ADD COLUMN "starts_at" timestamp with time zone;
--> statement-breakpoint
CREATE UNIQUE INDEX "raids_slot_uq" ON "raids" USING btree ("encounter_id","starts_at") WHERE "raids"."starts_at" IS NOT NULL AND "raids"."status" <> 'disbanded';
--> statement-breakpoint
-- Everyone chooses the floor they stand on; a party is where its leader is (A43).
ALTER TABLE "parties" DROP COLUMN "floor";
