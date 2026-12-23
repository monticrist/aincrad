// One kind of monster at a time (A44): what a single fight costs and pays, for the same hunters as ground-trials.mjs and by the
// same rules, the server's. The time after `atk` is how often a species strikes under them.
// node --import tsx scripts/species-trials.mjs [floor] [fights per cell] [species id part…]      CASES=lv3,lv5,lv5:3
import { BALANCE, HUNTING_AREAS, MONSTERS, NPC_ADVENTURERS, fieldInterval, shopWeapon } from '@aincrad/game-data';
import { DEFAULT_POLICY, npcAlly, simulateHunting } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [floor = 1, fights = 400] = process.argv.slice(2, 4).map(Number);
const wanted = process.argv.slice(4);
const iron = shopWeapon('oneHandedSword', 1), G = BALANCE.gear;
const kit = (level, prof) => {
  if (level < 5) return liveState({ level, prof, potions: 0, ...(level >= 3 && { armorDef: G.firstArmor }) });
  const s = liveState({ level, weapon: iron.id, prof, armorDef: G.firstArmor + G.armorPerFloor * (floor - 1), potions: 0 });
  return { ...s, weapon: { ...s.weapon, atk: Math.round(s.weapon.atk * (1 + G.weaponPerFloor * (floor - 1))) } };
};
const PROF = { 1: 0, 2: 30, 3: 60, 4: 90, 5: 120, 6: 150, 8: 200, 10: 260 };
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2']
  .map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const cases = (process.env.CASES ?? 'lv3,lv5,lv5:3').split(',').map((c) => { const [l, size = '1'] = c.split(':'); return { level: Number(l.slice(2)), size: Number(size) }; });
BALANCE.hunting.followUpMax = 0;
const policy = { ...DEFAULT_POLICY, potionAt: 0 };

const homes = {};
for (const a of Object.values(HUNTING_AREAS)) if (a.floor === floor) for (const s of a.spawns) (homes[s.monsterId] ??= []).push(a);
const rows = Object.keys(homes).filter((id) => !wanted.length || wanted.some((w) => id.toLowerCase().includes(w.toLowerCase()))).sort((a, b) => MONSTERS[a].level - MONSTERS[b].level);
console.log(`floor ${floor}, ${fights} fights a cell. lost = HP lost per kill (% of the whole party's), s = seconds per kill, † = deaths per 100 fights, home = fights after which one turned back per 100`);
for (const id of rows) {
  const m = MONSTERS[id], field = { ...homes[id][0], encounterChance: 1, surroundChance: 0, spawns: [{ monsterId: id, weight: 1 }] };
  const cells = cases.map(({ level, size }) => {
    const fresh = { ...kit(level, PROF[level]), ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1) } }) };
    let lost = 0, kills = 0, ms = 0, dead = 0, home = 0, xp = 0, col = 0;
    const pool = fresh.maxHp + (fresh.party?.allies.reduce((a, x) => a + x.maxHp, 0) ?? 0);
    for (let i = 1; i <= fights; i++) {
      const r = simulateHunting(fresh, field, policy, 1, i * 15485863, { traceBouts: 1 });
      const k = Object.values(r.kills).reduce((a, b) => a + b, 0);
      kills += k; xp += r.xpGained; col += r.col; ms += r.trace[0]?.dur ?? 0;
      lost += r.damageTaken + (fresh.party?.allies.reduce((a, x) => a + Math.max(0, x.maxHp - (r.allyHp[x.key] ?? x.maxHp)), 0) ?? 0);
      dead += +(r.outcome === 'dead'); home += +(r.outcome !== 'dead' && r.state.phase === 'returning');
    }
    const per = Math.max(1, kills);
    return `${`lv${level}${size > 1 ? `×${size}` : ''}`.padEnd(6)} lost${(100 * lost / pool / per).toFixed(0).padStart(4)}%  ${(ms / 1000 / per).toFixed(1).padStart(5)}s  xp${(xp / per).toFixed(1).padStart(5)}  †${(100 * dead / fights).toFixed(1).padStart(5)}  home${(100 * home / fights).toFixed(0).padStart(4)}`;
  });
  console.log(`${`L${m.level} ${id}`.padEnd(22)} ${`hp${m.field.hp} atk${m.field.atk} ${fieldInterval(m)}ms`.padEnd(22)} ${cells.join('  |  ')}`);
}
