-- Names one draw of an account's pending profile, so that creation makes the character the player was shown (reroll).
ALTER TABLE "character_origins" ADD COLUMN "draw" uuid DEFAULT gen_random_uuid() NOT NULL;
