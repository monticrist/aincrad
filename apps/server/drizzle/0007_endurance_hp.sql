-- Drop the old +25 HP/level exactly once. Preserve the living character's HP ratio.
WITH prior AS (
  SELECT id, 200 + 6 * (attributes->>'endurance')::integer AS endurance_hp
  FROM characters WHERE status = 'alive' AND level > 1
)
UPDATE characters AS c
SET hp = CASE WHEN c.hp > 0 THEN greatest(1, round(c.hp::numeric * prior.endurance_hp / c.max_hp)::integer) ELSE 0 END,
    max_hp = prior.endurance_hp
FROM prior
WHERE c.id = prior.id AND c.max_hp = prior.endurance_hp + 25 * (c.level - 1);
