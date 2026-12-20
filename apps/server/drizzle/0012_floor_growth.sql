-- Preserve current health fraction for existing living adventurers above the starting range.
WITH pools AS (
  SELECT id, 200 + 6 * (attributes->>'endurance')::integer
    + round(206::numeric * (level - 6) * (level - 6) / (level - 3))::integer AS new_max
  FROM characters WHERE status = 'alive' AND level > 6 AND max_hp > 0
)
UPDATE characters AS c
SET hp = CASE WHEN c.hp > 0 THEN greatest(1, round(c.hp::numeric * pools.new_max / c.max_hp)::integer) ELSE 0 END,
    max_hp = pools.new_max
FROM pools WHERE c.id = pools.id AND c.max_hp <> pools.new_max;
