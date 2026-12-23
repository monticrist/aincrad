CREATE TABLE "battle_replays" (
	"battle_id" uuid PRIMARY KEY NOT NULL,
	"replay" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "battle_replays" ADD CONSTRAINT "battle_replays_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE cascade ON UPDATE no action;