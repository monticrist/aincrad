-- Where a character stands between hunts: one of its floor's towns, the gate town when null (A44).
ALTER TABLE "characters" ADD COLUMN "town" text;
--> statement-breakpoint
-- Towns now have to be found. A map drawn before that already shows where its roads lead.
INSERT INTO "account_knowledge" ("account_id", "fragment_id", "observations", "confidence", "source", "acquired_at", "changed_at")
SELECT k."account_id", 'town:' || r."town" || ':place', 1, 'verified', 'exploration', max(k."acquired_at"), max(k."changed_at")
FROM "account_knowledge" k
JOIN (VALUES
  ('f1-horunka-forest', 'f1-horunka', 3), ('f1-nepent-grove', 'f1-horunka', 2),
  ('f1-labyrinth-outskirts', 'f1-tolbana', 3), ('f1-wind-grassland', 'f1-razel', 5)
) AS r("area", "town", "cells") ON k."fragment_id" LIKE 'map:' || r."area" || ':%.%'
GROUP BY k."account_id", r."area", r."town", r."cells"
HAVING count(*) >= r."cells"
ON CONFLICT DO NOTHING;
