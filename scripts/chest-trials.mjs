// What opening a sealed chest comes to (A68): the alarm calls in one for every hunter and by floor `BALANCE.hunting.chest.extra` more.
// Each try sets out fresh for it, as the server's rules have it (`liveState`), and ends when the ring is beaten or not.
// node --import tsx scripts/chest-trials.mjs [floor] [tries per row]      CASES=lv5,lv8:3   POTIONS=5   ATTITUDE=careful   EXTRA=1
import { BALANCE, CHESTS, HUNTING_AREAS, NPC_ADVENTURERS, chestId, shopWeapon } from '@aincrad/game-data';
import { STARTING_POLICY, npcAlly, simulateHunting, withAttitude } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';

const [floor = 1, tries = 300] = process.argv.slice(2).map(Number);
if (process.env.EXTRA) BALANCE.hunting.chest.extra.fill(Number(process.env.EXTRA));
const G = BALANCE.gear, iron = shopWeapon('oneHandedSword', 1);
const POLICY = process.env.ATTITUDE ? withAttitude(STARTING_POLICY, process.env.ATTITUDE) : STARTING_POLICY;
const TEAM = ['npc-tank-1', 'npc-support-1', 'npc-striker-1', 'npc-tank-2', 'npc-striker-2'].map((id) => npcAlly(NPC_ADVENTURERS.find((n) => n.id === id)));
const hunter = (level) => {
  const s = liveState({ level, potions: Number(process.env.POTIONS ?? 5), prof: Math.min(400, level * 28), armorDef: level < 3 ? 1 : G.firstArmor + G.armorPerFloor * (floor - 1), ...(level >= 5 && { weapon: iron.id }) });
  return level >= 5 ? { ...s, weapon: { ...s.weapon, atk: Math.round(s.weapon.atk * (1 + G.weaponPerFloor * (floor - 1))) } } : s;
};
for (const c of CHESTS.filter((x) => x.sealed && HUNTING_AREAS[x.areaId].floor === floor)) {
  console.log(`${c.nameKo} · ${HUNTING_AREAS[c.areaId].nameKo}`);
  for (const [lv, size = 1] of (process.env.CASES ?? 'lv3,lv5,lv8,lv10,lv3:3,lv5:3,lv8:3,lv5:6').split(',').map((s) => s.replace('lv', '').split(':').map(Number))) {
    const own = hunter(lv), n = { opened: 0, lost: 0, dead: 0 };
    let low = 0;
    for (let i = 0; i < tries; i++) {
      const chests = [{ id: chestId(c), x: c.x, y: c.y, sealed: true, seek: true }];
      let state = { ...own, chests, ...(size > 1 && { party: { role: 'striker', leader: true, allies: TEAM.slice(0, size - 1) } }) }, rng = 1000 * i + 7;
      for (let bout = 0; bout < 400; bout++) {
        const r = simulateHunting(state, HUNTING_AREAS[c.areaId], POLICY, 1, rng);
        const end = r.chests?.find((x) => x.how !== 'seen');
        if (r.outcome === 'dead' && end) { n.dead++; break; }
        if (end) { n[end.how]++; low += r.minHpFraction; break; }
        // what is measured is the ring: everything met on the way there is forgotten again
        rng = r.rngState;
      }
    }
    const sum = n.opened + n.lost + n.dead;
    console.log(`  Lv${lv} ${size === 1 ? '혼자 ' : `${size}명`}  열림 ${(100 * n.opened / sum).toFixed(0).padStart(3)}%  물러남 ${(100 * n.lost / sum).toFixed(0).padStart(3)}%  죽음 ${(100 * n.dead / sum).toFixed(1).padStart(4)}%  남은 최저 체력 ${(100 * low / Math.max(1, sum - n.dead)).toFixed(0)}%  (${sum})`);
  }
}
