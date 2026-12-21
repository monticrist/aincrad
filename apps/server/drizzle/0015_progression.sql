-- Match maxHpFor, preserving health fraction on existing saves.
WITH inputs AS (
  SELECT id, (attributes->>'endurance')::integer AS endurance,
         greatest(level - 12, 0)::numeric AS advanced,
         8 * greatest(0, least(level, 12) - 3) AS intro
  FROM characters WHERE status = 'alive' AND max_hp > 0
), pools AS (
  SELECT id, 200 + 6 * endurance + floor(0.5 +
    (intro + 160 * advanced * advanced / (advanced + 3)) * (1 + 0.01 * (endurance - 8)))::integer AS new_max
  FROM inputs
)
UPDATE characters AS c
SET hp = CASE WHEN c.hp > 0 THEN least(pools.new_max, greatest(1, round(c.hp::numeric * pools.new_max / c.max_hp)::integer)) ELSE 0 END,
    max_hp = pools.new_max
FROM pools WHERE c.id = pools.id AND c.max_hp <> pools.new_max;
