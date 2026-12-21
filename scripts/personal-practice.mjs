// Controlled drill, not a forecast of kills per hour. Keep attacks identical
// across profiles even where the species does not normally use a thrust.
import assert from 'node:assert/strict';
import { getMonster } from '@aincrad/game-data';
import { statsAtFloor, FieldPractice, learnAttack, fieldLimits, fieldGrowthScale } from '@aincrad/game-engine';
import { makeState } from '../packages/game-engine/test/hunting-helpers.ts';

function drill(m, floor = 1, level = 6) {
  const s = makeState({ level, attrs: { observation: 8 } });
  let f = s.familiarity;
  for (let n = 0; n < 1000; n++) {
    const p = new FieldPractice(m);
    p.defend('thrust', 'parry', 0);
    p.defend('slash', 'guard', 0);
    p.apply(s.attributes, f, floor, level);
    for (const pattern of ['thrust', 'slash']) {
      f = learnAttack(f, { side: 'face', attack: { pattern, weapon: 'axe' } }, 8,
        fieldGrowthScale(floor, level), fieldLimits(floor).familiarity, m.sprite, m.stats);
    }
  }
  assert.equal(f.directions.thrust.use, undefined);
  return { reflex: f.practice.reaction, vision: f.practice.accuracy, distance: f.practice.parrying,
    judgment: f.practice.judgment, balance: f.practice.guarding, thrustDefense: f.directions.thrust.face.value };
}

const results = [];
for (const id of ['frenzyBoar', 'littleNepenthes', 'forestWolf', 'ruinKoboldTrooper', 'ruinKoboldSentinel', 'koboldLord']) {
  const m = getMonster(id);
  const original = drill(m);
  assert.deepEqual(drill({ ...m, level: 100, hp: 100000, atk: 9999 }), original);
  const upstairs = drill(m, 75, 100);
  for (const key of ['reflex', 'vision', 'distance', 'judgment', 'thrustDefense']) assert.equal(upstairs[key], original[key]);
  const stronger = drill({ ...m, stats: statsAtFloor(m.stats, 75) }, 75, 100);
  for (const key of ['reflex', 'vision', 'distance', 'judgment', 'thrustDefense']) assert.ok(stronger[key] > original[key]);
  results.push({ id, ...Object.fromEntries(Object.entries(original).map(([k, v]) => [k, +v.toFixed(3)])) });
}
console.table(results);
