-- Keep past growth choices and combat history. Rebase living health to Lv.100.
-- The numeric expression is maxHpFor(100) from 0013 with advanced = 88.
WITH pools AS (
  SELECT id, 200 + 6 * e + round((72 + 160::numeric * 88 * 88 / 91) * (1 + 0.01 * (e - 8)))::int AS cap
  FROM (SELECT id, (attributes->>'endurance')::int AS e FROM characters
        WHERE status = 'alive' AND level >= 100) AS old
)
UPDATE characters AS c
SET level = 100, xp = 0, max_hp = pools.cap,
    hp = CASE WHEN c.hp > 0 THEN least(pools.cap, greatest(1, round(c.hp::numeric * pools.cap / c.max_hp)::int)) ELSE 0 END
FROM pools WHERE c.id = pools.id;
--> statement-breakpoint
WITH pools AS (
  SELECT npc_id, 200 + 6 * e + round((72 + 160::numeric * 88 * 88 / 91) * (1 + 0.01 * (e - 8)))::int AS cap,
         (hunt->>'hp')::numeric AS hp, (hunt->>'maxHp')::numeric AS prior
  FROM (SELECT npc_id, career->'hunt' AS hunt, (career#>>'{hunt,attributes,endurance}')::int AS e
        FROM npc_careers WHERE (career#>>'{hunt,level}')::int >= 100) AS old
)
UPDATE npc_careers AS n
SET career = jsonb_set(n.career, '{hunt}', (n.career->'hunt') || jsonb_build_object(
  'level', 100, 'xp', 0, 'maxHp', cap,
  'hp', CASE WHEN hp > 0 THEN least(cap, greatest(1, round(hp * cap / prior)::int)) ELSE 0 END))
FROM pools WHERE n.npc_id = pools.npc_id;
