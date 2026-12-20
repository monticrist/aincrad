// Isolate learning from combat survival. Each encounter has a single parried thrust.
import { getMonster } from '@aincrad/game-data';
import { FieldPractice, fieldMonster, personalChallenge, learnAttack, fieldLimits, fieldGrowthScale } from '@aincrad/game-engine';
import { makeState, area } from '../packages/game-engine/test/hunting-helpers.ts';

const boar = fieldMonster(area('f1-west-field'), getMonster('frenzyBoar'), 0.5);
const results = [];
for (const [floor, level, enemy] of [[1, 1, 1], [1, 100, 1], [75, 100, 1], [75, 100, 84]]) {
  const m = { ...boar, level: enemy };
  const s = makeState({ level, attrs: { observation: 8 } });
  const difficulty = personalChallenge(m);
  let f = s.familiarity;
  for (let n = 1; n <= 10000; n++) {
    const p = new FieldPractice(m);
    p.defend(m.attack.pattern, 'parry', 0);
    p.apply(s.attributes, f, floor, level);
    f = learnAttack(f, { side: 'face', attack: m.attack }, s.attributes.observation,
      fieldGrowthScale(floor, level), fieldLimits(floor).familiarity, m.sprite, difficulty);
    if ([1000, 5000, 10000].includes(n)) results.push({
      floor, level, enemy, encounters: n, reflexGain: +f.practice.reaction.toFixed(2),
      thrustDefense: +f.directions.thrust.face.value.toFixed(2), thrustUse: f.directions.thrust.use?.seen ?? 0,
    });
  }
}
console.table(results);
