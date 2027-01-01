import type { AttributeKey, Attributes, MoveCondition, ReadPhase } from '@aincrad/shared';
import type { MonsterDef } from '@aincrad/game-data';
import type { Confidence } from './knowledge.ts';

/** Only facts the account already holds can make a move selectable. */
export function moveConditions(mon: MonsterDef, known: (key: string) => Confidence | undefined) {
  const result: MoveCondition[] = [];
  // there is nothing to time a plan by in one that only plays dead (A89)
  for (const ability of [null, ...mon.abilities.filter((ab) => ab.manner !== 'feign')]) {
    const move = ability?.id ?? 'basic';
    const confidence = known('monster:' + mon.id + ':' + (ability ? 'ability:' + move : 'attack'));
    if (!confidence) continue;
    const attack = ability ? ability.attack : mon.attack;
    const name = ability?.nameKo ?? '기본 공격';
    const add = (phase: ReadPhase, text: string, skills: AttributeKey[]) => {
      result.push({ key: 'cue:' + move + ':' + phase, move, phase, label: name + ' · ' + text, skills, confidence });
    };
    switch (ability?.kind) {
      case 'charge': add('prepare', '몸을 낮출 때', ['anticipation', 'parrying']); break;
      case 'acidSpit': add('prepare', '분사 직전', ['observation', 'reaction']); break;
      case 'packHowl': add('prepare', '무리를 부르기 전', ['detection', 'judgment']); break;
      case 'heavyCleave': add('prepare', '도끼를 들어 올릴 때', ['composure', 'parrying']); break;
      case 'arcCut': add('prepare', '베기 준비 자세', ['accuracy', 'combination']); break;
      default: add('prepare', '준비할 때', ['accuracy', 'anticipation']);
    }
    if (confidence === 'observed') continue;
    if (attack) {
      add('self', '나를 노릴 때', ['spatialAwareness', 'anticipation']);
      if (confidence === 'verified') add('ally', '동료를 노릴 때', ['spatialAwareness', 'cooperation']);
    }
    add('recover', '동작 직후 빈틈', ['combination', 'judgment']);
  }
  return result;
}

/** After noticing the motion, can this hunter distinguish its intent? No hidden ratings go to the client. */
export function readingChance(cue: MoveCondition, a: Attributes, mon: MonsterDef) {
  const stats = mon.stats;
  const ability = cue.skills.reduce((sum, key) => sum + a[key], 0) / cue.skills.length;
  const difficulty = cue.phase === 'recover' ? (stats.quickness + stats.poise) / 2
    : cue.phase === 'prepare' ? (stats.deception + stats.quickness) / 2
    : (stats.deception + stats.footwork + stats.pressure) / 3;
  const learned = { observed: 0, inferred: .09, verified: .16 }[cue.confidence];
  return Math.min(.99, Math.max(.1, .65 + learned + .035 * (ability - difficulty)));
}
