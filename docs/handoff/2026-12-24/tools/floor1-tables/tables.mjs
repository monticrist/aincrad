// tables.mjs <results dir> [set…]: the results of measure.mjs as the rows of the documents' tables, with what the sentences under them need
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const [dir, ...wanted] = process.argv.slice(2), read = (p) => (existsSync(`${dir}/${p}.txt`) ? readFileSync(`${dir}/${p}.txt`, 'utf8') : '');
const NAMES = { 'west-field': '시작의 도시 서쪽 평원', 'north-plain': '북문 대평원', 'wind-grassland': '바람결 초원', 'east-pass': '동문 밖 돌산길', 'nepent-grove': '네펜데스 군락지', 'reed-marsh': '갈대 습지', 'windmill-vale': '풍차 골짜기', 'fallen-keep': '무너진 성채터', 'horunka-forest': '호른카 숲', 'barren-terrace': '메마른 단구', 'labyrinth-outskirts': '미궁 구역 외곽', 'labyrinth-halls': '미궁 하층' };
const G = Object.keys(NAMES), num = (v) => Math.round(v).toLocaleString('en-US'), show = (what) => !wanted.length || wanted.includes(what), say = (...a) => console.log(...a);
export const ground = (p) => { const m = read(p).match(/kills\/h\s*(\S+)\s+xp\/h\s*(\S+)\s+col\/h\s*(\S+)\s+dead\s*(\S+) \((\S+)\)\s+outing\s*(\S+)\s+road%\s*(\S+)\s+rest%\s*(\S+)/); return m && { kills: +m[1], xp: +m[2], col: +m[3], dead: +m[4], onRoad: +m[5], outing: +m[6], road: +m[7], rest: +m[8] }; };
const cell = (r) => (r ? `${num(r.kills)} · ${num(r.xp)} · ${num(r.col)} · ${r.dead >= 39.5 ? `**${num(r.dead)}**` : num(r.dead)}` : '…');
const sized = (set, g) => ['lv5', 'lv5x3', 'lv8x6'].map((c) => ground(`${set}/${g}.${c}`));
for (const set of ['ground', 'traits', 'away']) if (show(set) && existsSync(`${dir}/${set}`)) {
  say(`\n## ${set}: kills · xp · Col an hour · deaths per 100 h (alone lv5 | three lv5 | six lv8); share of time at rest`);
  for (const g of G) { const r = sized(set, g); say(`| ${NAMES[g]} | ${r.map(cell).join(' | ')} |${set === 'ground' ? `   rest ${r.map((a) => a?.rest ?? '…').join(' / ')} %` : ''}`); }
  if (set !== 'ground') for (const [i, who] of ['alone', 'three', 'six'].entries()) { // against the table of the grounds
    const d = (k) => G.map((g) => [sized(set, g)[i], sized('ground', g)[i], g]).filter(([a, b]) => a && b).map(([a, b, g]) => [100 * (a[k] / b[k] - 1), g]).sort((a, b) => a[0] - b[0]);
    if (d('col').length) say(`${who}: ${['xp', 'col'].map((k) => { const v = d(k); return `${k} ${v[0][0].toFixed(0)} % (${v[0][1]}) … ${v.at(-1)[0].toFixed(0)} % (${v.at(-1)[1]})`; }).join(', ')} against the table`);
  }
}
if (show('two') && existsSync(`${dir}/two`)) { say('\n## two lv5'); for (const g of G) say(`| ${NAMES[g]} | ${cell(ground(`two/${g}`))} |   beside three: ${cell(ground(`ground/${g}.lv5x3`))}`); }
if (show('gate')) { const r = ground('gate/labyrinth-outskirts.lv5x3'); if (r) say(`\n## only the gate town known, three lv5, labyrinth outskirts: ${cell(r)}, beside ${cell(ground('ground/labyrinth-outskirts.lv5x3'))}`); }
const NIGHT = /^(\S+)\s+(\S+)\s+(\d+)\|\s*(\d+)%\s*(\d+)%\(\s*(\d+),\s*(\d+)\)\s*(\d+)\s*\|\s*(\d+)%\s*(\d+)%\s*(\d+)%\s*\|\s*(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*\|\s*(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*\|\s*(\S+)/;
export const nights = (p) => read(p).split('\n').map((l) => l.match(NIGHT)).filter(Boolean).map((m) => ({ ground: m[1], who: m[2], line: +m[3], dead: +m[4], home: +m[5], crystal: +m[6], limit: +m[7], stay: m[8] / 60, hunt: +m[9], settle: +m[10], rest: +m[11], xp: +m[12], col: +m[13], kills: +m[14], potions: +m[15], found: +m[17], breaks: +m[18], rings: +m[21], peak: +m[22] }));
const stay = (h) => `${h.toFixed(1).replace('.0', '')}시간`, night = (p) => { const [r] = nights(p); return r ? `${r.dead} % · ${r.crystal} % · ${stay(r.stay)} · ${r.xp}` : ''; };
if (show('night') && existsSync(`${dir}/night`)) {
  say('\n## a night away: died · home by crystal · median stay · xp an hour (alone | two lv7 | three lv7)');
  for (const [g, lv] of [['west-field', 2], ['north-plain', 3], ['east-pass', 5], ['wind-grassland', 5], ['horunka-forest', 5], ['nepent-grove', 5], ['reed-marsh', 7], ['fallen-keep', 7], ['windmill-vale', 7], ['barren-terrace', 7]])
    say(`| ${NAMES[g].replace('시작의 도시 ', '')} | 레벨 ${lv}: ${night(`night/${g}.lv${lv}`)} | ${night(`night/${g}.lv7x2`)} | ${night(`night/${g}.lv7x3`)} |`);
  for (const r of nights('night/labyrinth.lv7x6')) say(`six lv7, ten potions, ${r.ground}: died ${r.dead} %, crystal ${r.crystal} %, ${stay(r.stay)}, xp ${r.xp}`);
}
if (show('rests') && existsSync(`${dir}/rests`)) { say('\n## the rest line, lv5, west field: 사냥 · 준비 · 휴식 | 경험치 | 포션 | 결정으로 귀환 | 머문 시간   (died)'); for (const l of [40, 60, 80, 90]) { const [r] = nights(`rests/${l}`); if (r) say(`| ${l} % | ${r.hunt} · ${r.settle} · ${r.rest} % | ${r.xp} | ${r.potions.toFixed(1)} | ${r.crystal} % | ${stay(r.stay)} |   died ${r.dead} %`); } }
if (show('life') && existsSync(`${dir}/life`)) { say('\n## life skills, lv5, windy grassland: xp an hour | median stay | by the limit | died   (the sum of a night is xp an hour × the mean stay)');
  for (const [name, p] of [['야영하지 않는다', 'life/none'], ['60에서 야영한다', 'night/wind-grassland.lv5'], ['요리와 낚시 입문', 'life/novice'], ['숙련 100, 꼬치 셋', 'life/100']]) { const [r] = nights(p); if (r) say(`| ${name} | ${r.xp} | ${stay(r.stay)} | limit ${r.limit} %, crystal ${r.crystal} %, died ${r.dead} % | hunt ${r.hunt} %, breaks ${r.breaks}, peak stress ${r.peak}`); } }
if (show('towns') && existsSync(`${dir}/towns`)) { say('\n## how long the towns stay hidden'); for (const f of readdirSync(`${dir}/towns`).filter((f) => f.endsWith('.txt'))) say(read(`towns/${f.slice(0, -4)}`).trimEnd()); }
if (show('species') && existsSync(`${dir}/species`)) say(`\n## one species at a time\n${read('species/species').trimEnd()}`);
const TALE = /^(\S+)\s+(\S*)\s*→\s*(\S+)\s+lv(\d+)×(\d+) \| out\s*(\S+) \(\s*(\S+)\) road\s*(\S+) wait\s*(\S+) gather\s*(\S+) \(died\s*(\S+)%\) \| died\s*(\S+)%\s+homes\s*(\S+)/;
export const tales = (p) => read(p).split('\n').map((l) => l.match(TALE)).filter(Boolean).map((m) => ({ id: m[1], way: m[2], ending: m[3], level: +m[4], size: +m[5], out: +m[6], out90: +m[7], wait: +m[9], gather: +m[10], lost: +m[11], dead: +m[12], homes: +m[13] }));
for (const set of ['stories', 'scout']) if (show(set) && existsSync(`${dir}/${set}`)) { say(`\n## ${set}: minutes out (90 %) · died on the way | gathering · died`);
  const seen = {}; for (const f of readdirSync(`${dir}/${set}`).filter((f) => f.endsWith('.txt'))) for (const r of tales(`${set}/${f.slice(0, -4)}`)) (seen[r.id] ??= []).push(r);
  for (const [id, rows] of Object.entries(seen)) for (const r of rows.sort((a, b) => a.size - b.size)) say(`${id.padEnd(11)} lv${r.level}×${r.size} ${r.way.padEnd(6)} ${String(r.out).padStart(4)}분 (${r.out90}) · ${r.dead} %${r.gather ? ` | ${r.gather}분 · ${r.lost} %` : ''}${r.wait ? ` | wait ${r.wait}` : ''}   homes ${r.homes}${r.dead > 5 || r.lost > 5 ? '   ← more than one in twenty' : ''}`); }
if (show('duels') && existsSync(`${dir}/duels`)) { say('\n## named monsters, one meeting: won · died'); for (const f of readdirSync(`${dir}/duels`).filter((f) => f.endsWith('.txt'))) for (const l of read(`duels/${f.slice(0, -4)}`).split('\n').slice(1).filter(Boolean)) say(l); }
if (show('spare') && existsSync(`${dir}/spare`)) { say('\n## a creature to be spared, a species to be avoided: kills an hour'); for (const f of readdirSync(`${dir}/spare`).filter((f) => f.endsWith('.txt'))) say(`${f.slice(0, -4).padEnd(16)} ${read(`spare/${f.slice(0, -4)}`).trim()}`); }
if (show('tech') && existsSync(`${dir}/tech`)) { say('\n## six lv8 in the lower labyrinth, enough practice for Sonic Leap: deaths per 100 h');
  for (const k of ['auto', 'rage', 'sonic']) { const v = Array.from({ length: 10 }, (_, i) => ground(`tech/${k}.${i + 1}`)).filter(Boolean).map((r) => r.dead); if (v.length) { const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1)); say(`${k.padEnd(6)} ${mean.toFixed(1)} ± ${(sd / Math.sqrt(v.length)).toFixed(1)}   (${v.length} × 100 h)`); } } }
