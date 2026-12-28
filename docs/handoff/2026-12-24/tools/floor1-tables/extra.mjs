// extra.mjs <results>: what the documents only tell in sentences, as Markdown, read from the results
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2], text = (f) => existsSync(`${dir}/${f}.txt`) ? readFileSync(`${dir}/${f}.txt`, 'utf8') : '';
const NAMES = { 'west-field': '서쪽 평원', 'north-plain': '북문 대평원', 'wind-grassland': '바람결 초원', 'east-pass': '돌산길', 'nepent-grove': '네펜데스 군락지', 'reed-marsh': '갈대 습지',
  'windmill-vale': '풍차 골짜기', 'fallen-keep': '무너진 성채터', 'horunka-forest': '호른카 숲', 'barren-terrace': '메마른 단구', 'labyrinth-outskirts': '미궁 외곽', 'labyrinth-halls': '미궁 하층' };
const row = (f) => { const m = text(f).match(/kills\/h\s*([\d.]+)\s+xp\/h\s*([\d.]+)\s+col\/h\s*([\d.]+)\s+dead\s*([\d.]+)/); return m ? m.slice(1).map((v) => Math.round(+v)) : null; };
const cell = (r) => r ? r.map((v) => v.toLocaleString('en')).join(' · ') : '';
console.log('\n### 둘이 갈 때와 A48 이전 (「A48 이전」은 combat-1.4로 잰 값): 시간당 처치 · 경험치 · 콜 · 100시간당 사망\n\n| 사냥터 | 혼자 레벨 5, A48 이전 | 혼자 레벨 5, 지금 | 둘이 레벨 5, 지금 |\n|---|---:|---:|---:|');
for (const [id, ko] of Object.entries(NAMES)) console.log(`| ${ko} | ${cell(row(`before-A48/${id}.lv5`))} | ${cell(row(`ground/${id}.lv5`))} | ${cell(row(`two/${id}.lv5x2`) ?? row(`two/${id}`))} |`);
const story = (t) => t.split('\n').map((l) => l.match(/^(\S+)\s+(\S*)\s*→\s*\S+\s+lv(\d+)×(\d+) \| out\s*(\d+) \(\s*(\d+)\).*gather\s*(\d+) \(died\s*(\d+)%\) \| died\s*(\d+)%/)).filter(Boolean).map((m) => ({ id: m[1], way: m[2], lv: +m[3], n: +m[4], out: +m[5], gather: +m[7], lost: +m[8], died: +m[9] }));
const all = ['stories', 'levels'].flatMap((s) => existsSync(`${dir}/${s}`) ? readdirSync(`${dir}/${s}`).flatMap((f) => story(readFileSync(`${dir}/${s}/${f}`, 'utf8'))) : []);
const FAIL = { letters: '마지막 한 통', map: '서명 없는 지도', medicine: '숲의 약', windmill: '멈춘 풍차', forge: '부러진 검의 값', 'three-days': '사흘', names: '닳은 이름', lamps: '등불지기', witness: '돌아온 한 사람' };
const TWO = { windmill: { drive: ', 쫓는다', wait: ', 지킨다' } }, SIZE = { 'three-days': [2, 3], names: [2, 3], lamps: [6], witness: [6] };
console.log('\n### 기준에 못 미치는 이야기를 더 높은 레벨에서 (권장 레벨은 200번, 그 위는 100번씩). 끝내지 못하고 죽은 비율, 재료는 모으는 동안 죽은 비율\n\n| 이야기 | 인원 | 권장 레벨 | 그 위 | 더 위 |\n|---|---|---:|---:|---:|');
for (const [id, ko] of Object.entries(FAIL)) for (const n of SIZE[id] ?? [1]) { const seen = new Set();
  for (const way of [...new Set(all.filter((r) => r.id === id).map((r) => r.way))]) { const rows = all.filter((r) => r.id === id && r.n === n && r.way === way).sort((a, b) => a.lv - b.lv);
    const cells = rows.map((r) => `레벨 ${r.lv}: ${[r.out ? `${r.died} %` : '', r.gather ? `재료 ${r.lost} %` : ''].filter(Boolean).join(', ')}`), key = cells.join('|'); if (!rows.length || seen.has(key)) continue; seen.add(key);
    console.log(`| ${ko}${TWO[id]?.[way] ?? ''} | ${n === 1 ? '혼자' : { 2: '둘', 3: '셋', 6: '여섯' }[n]} | ${[cells[0], cells[1] ?? '', cells[2] ?? ''].join(' | ')} |`); } }
const SOLO = { runaway: ['서문을 나간 아이', 1], supply: ['따뜻한 수레', 1], letters: ['마지막 한 통', 1], map: ['서명 없는 지도', 1], medicine: ['숲의 약', 1], 'grey-muzzle': ['잿빛주둥이', 1], well: ['우물지기', 1], windmill: ['멈춘 풍차', 1],
  forge: ['부러진 검의 값', 1], 'three-days': ['사흘', 2], names: ['닳은 이름', 2], lamps: ['등불지기', 6], witness: ['돌아온 한 사람', 6] };
const from = (set) => existsSync(`${dir}/${set}`) ? readdirSync(`${dir}/${set}`).filter((f) => f.endsWith('.txt')).flatMap((f) => story(readFileSync(`${dir}/${set}/${f}`, 'utf8'))) : [];
const base = from('stories'), up = from('levels'), grown = from('grown'), grownUp = from('grownUp');
// at a fork the hunters of `grown` differ from way to way, so two ways that part only at the end are two samples of the same: their mean
const say = (rows, split) => { if (!rows.length) return ''; const mean = (k) => Math.round(rows.reduce((n, r) => n + r[k], 0) / rows.length), one = (r) => [r.out ? `${r.died} %` : '', r.gather ? `재료 ${r.lost} %` : ''].filter(Boolean).join(', ') || '0 %';
  return split ? rows.map(one).join(' / ') : one({ out: mean('out'), died: mean('died'), gather: mean('gather'), lost: mean('lost') }); };
if (grown.length) { console.log('\n### 실제 캐릭터에 가까운 사냥꾼으로 (시작 능력치가 저마다 다르고, 레벨마다 성장 하나를 고르고, 타고난 특성 둘을 갖는다). 끝내지 못하고 죽은 비율\n\n| 이야기 | 레벨 · 인원 | 측정용 사냥꾼 | 실제에 가까운 사냥꾼 | 실제에 가까운 사냥꾼, 더 높은 레벨 |\n|---|---|---:|---:|---:|');
  for (const [id, [ko, n]] of Object.entries(SOLO)) { const split = ['windmill', 'grey-muzzle'].includes(id), pick = (rows) => rows.filter((r) => r.id === id && r.n === n), a = pick(base), g = pick(grown), u = pick(grownUp); if (!g.length) continue;
    console.log(`| ${ko}${id === 'windmill' ? ' (쫓는다 / 지킨다)' : id === 'grey-muzzle' ? ' (쓰러뜨린다 / 지켜본다)' : ''} | ${a[0].lv} · ${n === 1 ? '혼자' : { 2: '둘', 6: '여섯' }[n]} | ${say(a, split)} | ${say(g, split)} | ${u.length ? `레벨 ${u[0].lv}: ${say(u, split)}` : ''} |`); } }
const duel = (set) => existsSync(`${dir}/${set}`) ? readdirSync(`${dir}/${set}`).filter((f) => f.endsWith('.txt') && !/x3/.test(f)).flatMap((f) => readFileSync(`${dir}/${set}/${f}`, 'utf8').split('\n').map((l) => l.match(/^(\S+)\s+lv(\d+)×1 (known|unknown)\s*\| won\s*(\d+)\s+died\s*([\d.]+)/)).filter(Boolean)) : [];
const plain = duel('duels'), real = duel('grownDuels');
if (real.length) { console.log('\n### 이름 있는 괴물을 혼자 만났을 때 (400번씩): 이김 · 죽음 %, 측정용 사냥꾼 → 실제에 가까운 사냥꾼\n\n| 괴물 | 레벨 | 처음 만났을 때 | 모두 알고 있을 때 |\n|---|---|---:|---:|');
  const at = (rows, id, lv, k) => { const m = rows.find((r) => r[1] === id && r[2] === lv && r[3] === k); return m ? `${m[4]} · ${+m[5]}` : '?'; };
  for (const [id, ko] of [['greyMuzzle', '잿빛주둥이'], ['oldTrapper', '늙은 덫꾼'], ['nameThief', '이름 꿴 도굴꾼']]) for (const lv of [...new Set(real.filter((r) => r[1] === id).map((r) => r[2]))])
    console.log(`| ${ko} | ${lv} | ${at(plain, id, lv, 'unknown')} → ${at(real, id, lv, 'unknown')} | ${at(plain, id, lv, 'known')} → ${at(real, id, lv, 'known')} |`); }
{ console.log('\n### 소드 스킬: 레벨 8 여섯이 미궁 하층에서 100시간에 죽는 수 (타고난 특성, 1,000시간씩)\n\n| 알아서 고른다 | 레이지 스파이크만 | 소닉 리프만 |\n|---:|---:|---:|');
  const s = ['auto', 'rage', 'sonic'].map((k) => { const v = Array.from({ length: 10 }, (_, i) => text(`tech/${k}.${i + 1}`).match(/dead\s*([\d.]+)/)?.[1]).filter(Boolean).map(Number), m = v.reduce((a, b) => a + b, 0) / v.length; return `${m.toFixed(0)} ± ${Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) / v.length).toFixed(0)}`; }); console.log(`| ${s.join(' | ')} |`); }
