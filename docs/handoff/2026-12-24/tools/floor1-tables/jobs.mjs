// The measurements behind floor 1's tables, one small job a cell, so that a dozen processes can share them.
// jobs(what, kit): [{ name, script | stdin, args, env }]; paths are taken from the worktree one stands in, `kit` is this folder.
const GROUNDS = ['west-field', 'north-plain', 'wind-grassland', 'east-pass', 'nepent-grove', 'reed-marsh', 'windmill-vale', 'fallen-keep', 'horunka-forest', 'barren-terrace', 'labyrinth-outskirts', 'labyrinth-halls'];
const x = (c) => c.replace(':', 'x'), of = (script) => ({ script: `scripts/${script}-trials.mjs` });
const NIGHT = [['west-field', 'lv2'], ['north-plain', 'lv3'], ['east-pass', 'lv5'], ['wind-grassland', 'lv5'], ...['horunka-forest', 'nepent-grove'].flatMap((g) => [[g, 'lv5'], [g, 'lv7:2'], [g, 'lv7:3']]),
  ...['reed-marsh', 'fallen-keep', 'windmill-vale', 'barren-terrace'].flatMap((g) => [[g, 'lv7'], [g, 'lv7:2'], [g, 'lv7:3']])];
const PACK = { PACK: '5,1' }, DEEP = { PACK: '10,1' }, wind = [8, 60, 'wind-grassland'], lone = { ...PACK, CASES: 'lv5' };
const grounds = (env, name = (g, c) => `${g}.${x(c)}`, cases = ['lv8:6', 'lv5:3', 'lv5'], how = () => of('ground')) => cases.flatMap((c) => GROUNDS.map((g) => ({ name: name(g, c), ...how(), args: [1, 100, g], env: { CASES: c, ...env } })));
const story = (name, args, env) => ({ name, ...of('story'), args, env });
export const SETS = {
  // docs/FIRST_FLOOR_FIELD.md: the table of the grounds; with innate traits; settled every five minutes; in twos
  ground: () => grounds({}), traits: () => grounds({ TRAITS: '1' }), two: () => grounds({}, (g) => g, ['lv5:2']),
  away: (kit) => grounds({ SETTLE: '20' }, undefined, ['lv8:6', 'lv5:3'], () => ({ stdin: `${kit}/var/ground.mjs` })),
  gate: () => [{ name: 'labyrinth-outskirts.lv5x3', ...of('ground'), args: [1, 100, 'labyrinth-outskirts'], env: { CASES: 'lv5:3', TOWNS: 'gate' } }],
  // a night away, the rest lines, how long the towns stay hidden, one species at a time
  night: () => [...NIGHT.map(([g, c]) => ({ name: `${g}.${x(c)}`, ...of('endurance'), args: [8, 60, g], env: { ...PACK, CASES: c } })), { name: 'labyrinth.lv7x6', ...of('endurance'), args: [8, 60, 'labyrinth'], env: { ...DEEP, CASES: 'lv7:6' } }],
  rests: () => ['40', '60', '80', '90'].map((r) => ({ name: r, ...of('endurance'), args: [8, 60, 'west-field'], env: { ...lone, RESTS: r } })),
  towns: () => ['horunka-forest', 'east-pass', 'wind-grassland', 'windmill-vale', 'north-plain', 'labyrinth-outskirts'].map((g) => ({ name: g, ...of('discovery'), args: [60, g], env: {} })),
  species: () => [{ name: 'species', ...of('species'), args: [1, 400], env: { CASES: 'lv3,lv5,lv5:3' } }],
  // docs/LIFE_SKILLS.md: the night on the windy grassland (its second row is wind-grassland.lv5 of `night`)
  life: () => [['none', { POLICY: '{"breakAt":null}' }], ['novice', { LIFE: '{"cooking":0,"fishing":0}' }], ['100', { LIFE: '{"cooking":100,"fishing":100}', MEALS: '3' }]].map(([name, env]) => ({ name, ...of('endurance'), args: wind, env: { ...lone, ...env } })),
  // docs/QUESTS.md section 7: the stories, their named monsters; searching by looking
  stories: () => [...['witness', 'lamps'].flatMap((q) => ['6', '2', '1'].map((n) => story(`${q}.x${n}`, [200, q], { SIZES: n, ...DEEP }))), ...['three-days', 'names'].flatMap((q) => ['1', '2', '3'].map((n) => story(`${q}.x${n}`, [200, q], { SIZES: n }))),
    ...['windmill', 'grey-muzzle', 'forge', 'medicine', 'supply', 'map', 'well', 'letters', 'runaway', 'fisher'].flatMap((q) => ['1', '3'].map((n) => story(`${q}.x${n}`, [200, q], { SIZES: n })))],
  // the stories that fail more often than one time in twenty at their level: one and three levels above it (two for the last)
  levels: () => [...['letters', 'map', 'medicine', 'forge', 'windmill'].map((q) => [q, '1', [1, 3], PACK]), ...['three-days', 'names'].map((q) => [q, '2,3', [1, 3], PACK]), ['lamps', '6', [1, 3], DEEP], ['witness', '6', [1, 2], DEEP]]
    .flatMap(([q, sizes, ups, pack]) => ups.map((up) => story(`${q}.up${up}`, [100, q], { SIZES: sizes, LEVEL: String(up), PACK: pack === DEEP ? '10,1' : '5,0' }))),
  // all of them by hunters as the server makes them (GROWN=1: a start of their own, a growth choice a level, two innate traits), at their level and three above it
  grown: (kit) => [["windmill", "1", 100], ["medicine", "1", 200], ["forge", "1", 100], ["three-days", "2", 200], ["names", "2", 100], ["letters", "1", 100], ["map", "1", 100], ["lamps", "6", 100], ["witness", "6", 100], ["grey-muzzle", "1", 100], ["well", "1", 100], ["supply", "1", 100], ["runaway", "1", 100]]
    .map(([q, sizes, lives]) => ({ name: q, stdin: `${kit}/var/story.mjs`, args: [lives, q], env: { GROWN: "1", SIZES: sizes, ...(sizes === "6" ? DEEP : { PACK: "5,0" }) } })),
  grownUp: (kit) => [["windmill", "1", 100], ["medicine", "1", 200], ["forge", "1", 100], ["three-days", "2", 200], ["names", "2", 100], ["letters", "1", 100], ["lamps", "6", 100], ["witness", "6", 100]]
    .map(([q, sizes, lives]) => ({ name: q, stdin: `${kit}/var/story.mjs`, args: [lives, q], env: { GROWN: "1", LEVEL: q === "witness" ? "2" : "3", SIZES: sizes, ...(sizes === "6" ? DEEP : { PACK: "5,0" }) } })),
  grownDuels: (kit) => ["grey-muzzle", "three-days", "names"].map((q) => ({ name: q, stdin: `${kit}/var/story.mjs`, args: [400, q], env: { GROWN: "1", SIZES: "1", DUEL: "400" } })),
  duels: () => ['grey-muzzle', 'three-days', 'names'].flatMap((q) => ['1', '3'].map((n) => story(`${q}.x${n}`, [400, q], { SIZES: n, DUEL: '400' }))),
  scout: () => ['lamps', 'witness'].flatMap((q) => ['1', '2', '6'].map((n) => story(`${q}.x${n}`, [200, q], { SIZES: n, ...DEEP, SCOUT: '1' }))),
  // QUESTS.md section 3 (a creature to be spared) and FIRST_FLOOR_FIELD.md (avoiding a species); docs/MILESTONES.md (one technique against the choice of one's own)
  spare: (kit) => [...[1, 3].flatMap((n) => [[`spare.wolf.x${n}`, ['spare', 'wind-grassland', 'direWolf', 4, n, 25]], [`spare.crow.x${n}`, ['spare', 'windmill-vale', 'valeCrow', 5, n, 25]]]),
    ['avoid.none', ['none', 'wind-grassland', 'direWolf', 5, 1, 25]], ['avoid.wolf', ['avoid', 'wind-grassland', 'direWolf', 5, 1, 25]], ['avoid.none.vale', ['none', 'windmill-vale', 'forestWolf', 5, 1, 25]], ['avoid.wolf.vale', ['avoid', 'windmill-vale', 'forestWolf', 5, 1, 25]]]
    .map(([name, args]) => ({ name, stdin: `${kit}/var/spare.mjs`, args, env: { RULES: 'combat-1.4' } })),
  tech: (kit) => Array.from({ length: 10 }, (_, i) => i + 1).flatMap((seed) => [['auto', null], ['rage', 'rageSpike'], ['sonic', 'sonicLeap']].map(([name, id]) => ({ name: `${name}.${seed}`, stdin: `${kit}/var/ground.mjs`, args: [1, 100, 'labyrinth-halls'],
    env: { CASES: 'lv8:6', PROF: '230', TRAITS: '1', SEED: String(seed), ...(id && { POLICY: JSON.stringify({ swordSkillId: id }) }) } }))),
};
export const jobs = (what, kit) => { const set = SETS[what]; if (!set) throw new Error(`no set ${what}: ${Object.keys(SETS).join(' ')}`); return set(kit); };
