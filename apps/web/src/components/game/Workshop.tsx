import { useState } from 'react';
import { Fish, CookingPot, Scissors, Hammer, Sprout, ChevronDown } from 'lucide-react';
import { activeSkill, BALANCE, skillSlotRule, affordable, FORGE, LIFE, lifeGrowth, lifePercent, MATERIAL_LABELS, MEALS, RECIPES, type LifeId, type Recipe } from '@aincrad/game-data/public';
import { ko, type CharacterView, type LifeAction } from '@aincrad/shared';
import { useGame } from '../../api/GameContext.tsx';
import { api } from '../../api/client.ts';
import { Plate } from '../ui/Plate.tsx';
import { Anvil } from './Anvil.tsx';
import { Garden } from './Garden.tsx';
import { StressMeter } from './StressMeter.tsx';
import { StatusLine } from '../ui/StatusLine.tsx';
import './workshop.css';

const icons = { fishing: Fish, cooking: CookingPot, tailoring: Scissors, smithing: Hammer, farming: Sprout };
const hints = {
  fishing: '저수지에서 물고기를 낚고 긴장을 풉니다. 사냥 중 야영할 때는 아는 물가에서 낚시를 합니다. 첫 입문에는 재료가 들지 않습니다.',
  farming: '텃밭에 작물을 심어 요리와 낚시에 씁니다.',
  cooking: '사냥과 낚시, 텃밭에서 얻은 재료로 식사를 만듭니다. 사냥 중 야영할 때는 가진 재료로 바로 만들어 먹습니다. 요리를 배우지 않은 동료도 거래한 음식을 먹을 수 있습니다.',
  tailoring: '가죽과 실로 외투를 만듭니다. 제작한 방어구는 재봉을 해제해도 입을 수 있습니다.',
  smithing: '쇳조각으로 무기를 벼립니다. 완성품은 장비 화면에서 착용하거나 경매장에 내놓을 수 있습니다.',
};

/** `sent`: the weapon that the equipment page sends here to be enhanced */
export function Workshop({ c, freeSlot, sent = null }: { c: CharacterView; freeSlot: number | null; sent?: string | null }) {
  const { data, mutate, now } = useGame();
  const ripe = c.garden?.sown.filter(s => Date.parse(s.readyAt) <= now).length ?? 0;
  const openFloor = data?.world.frontier ?? 1;
  const job = c.activity?.work;
  const [chosen, choose] = useState<LifeId>(() => sent ? 'smithing' : RECIPES.find(r => r.id === job?.recipe)?.skill ?? 'fishing');
  const [anvil, setAnvil] = useState(!!sent);
  const [weapon, setWeapon] = useState<string>(FORGE[0][0]);
  const [batch, setBatch] = useState(1);
  const [book, openBook] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stock = (id: string) => c.inventory.find(i => i.itemId === id)?.quantity ?? 0;
  const skill = c.skills.find(s => s.skillId === chosen);
  const equipped = !!skill && activeSkill(skill);
  const slotCost = skillSlotRule(chosen)!.cost;
  const prof = skill?.proficiency ?? 0;
  const def = LIFE.find(s => s.id === chosen)!;
  const field = c.activity?.type === 'hunting';
  const stress = c.stress ?? 0;
  const run = async (fn: () => ReturnType<typeof api.life>) => {
    setBusy(true);
    setError('');
    const err = await mutate(fn);
    if (err) setError((ko.errors as Record<string, string>)[err] ?? ko.errors.generic);
    setBusy(false);
    return !err;
  };
  const act = (action: LifeAction) => run(() => api.life(action));
  // equipment comes a line a floor; those of floors nobody has reached yet are not listed
  const recipes = RECIPES.filter(r => r.skill === chosen && (chosen !== 'smithing' || r.id.endsWith(weapon)) && (r.floor ?? r.gear?.floor ?? 1) <= openFloor);
  const enhancing = chosen === 'smithing' && anvil;
  const makesGear = chosen === 'smithing' || chosen === 'tailoring';
  const doable = (r: Recipe) => prof >= r.need && affordable(r.inputs, stock) >= 1;
  // what can be made of what is at hand comes first; the rest of the book is a click away
  const shown = makesGear ? recipes : recipes.filter(doable), rest = makesGear ? [] : recipes.filter(r => !doable(r));
  const current = RECIPES.find(r => r.id === job?.recipe);
  const meals = MEALS.filter(m => stock(m.id) > 0);
  /** learning the trade, and putting it in a slot */
  const lessons = !skill ? <div className="work-line">
    <span>입문 비용 {def.cost} Col {def.proof && ' · ' + MATERIAL_LABELS[def.proof] + ' ' + stock(def.proof) + '/' + def.count + '개 소모'}</span>
    <button className="btn" data-kind="primary" disabled={busy || !!c.activity || c.col < def.cost || stock(def.proof) < def.count}
      onClick={() => act({ kind: 'learn', id: chosen })}>입문하기</button>
  </div> : slotCost === 0 ? <p>자동 적용</p> : <div className="work-line">
    <span>{equipped ? '장착 중 · 해제해도 숙련과 완성품은 유지됩니다.' :
      freeSlot === null ? '「전투 스킬」에서 다른 스킬을 해제해 주세요.' : '장착해야 제작과 사냥 효과가 활성화됩니다.'}</span>
    <button className="btn" disabled={busy || field || !!job || (!equipped && freeSlot === null)}
      onClick={() => run(() => api.slotSkill(chosen, equipped ? null : freeSlot))}>{equipped ? '장착 해제' : '장착하기'}</button>
  </div>;
  const line = (r: Recipe) => {
    const meal = MEALS.find(m => m.id === r.output);
    const need = Object.entries(r.inputs).map(([id, n]) => MATERIAL_LABELS[id] + ' ' + stock(id) + '/' + n * batch).join(' · ');
    const locked = prof < r.need;
    const missing = affordable(r.inputs, stock) < batch;
    return <div className="work-line work-recipe" key={r.id}>
      <div>
        <strong>{r.name} · {r.quantity * batch}개</strong>
        <p className="muted">{meal && <>{ko.workshop.calms(meal.relief)} · </>}{r.minutes * batch}분 · 숙련 +{(lifeGrowth(prof, r, batch) - prof).toFixed(1)}
          {r.gear && <> · {ko.inventory.shopFloor(r.gear.floor)}{r.gear.level > 1 && <> · {ko.equipment.needLevel(r.gear.level)}</>}</>}</p>
        <p>{[need || MATERIAL_LABELS[r.output], r.relief > 0 && '자연 회복 외 스트레스 −' + r.relief * batch].filter(Boolean).join(' · ')}</p>
      </div>
      <button className="btn" disabled={busy || !!c.activity || !equipped || locked || missing}
        onClick={() => act({ kind: 'work', id: r.id, count: batch })}>
        {locked ? '숙련 ' + r.need + ' 필요' : !equipped ? '장착 필요' : missing ? '재료 부족' : '작업 시작'}
      </button>
    </div>;
  };
  return <Plate id="workshop" title={ko.skills.views.workshop} headingLevel="h1" bare>
    <div className="workshop">
     <div className="work-state">
      <p className="work-line"><span>{ko.character.col}</span><strong className="num">{c.col.toLocaleString()}</strong></p>
      <StressMeter value={stress} />
      <p className="muted">{ko.stress.source} {ko.stress.town(BALANCE.psyche.relief.townPerHour)}</p>
      <p className="muted">{ko.stress.relief}</p>
      {meals.map(m => <div className="work-line" key={m.id}>
        <span>{m.name} × {stock(m.id)}</span>
        <button className="btn" disabled={busy || field || stress <= 0}
          onClick={() => act({ kind: 'eat', id: m.id })}>먹기 · −{Math.min(stress, m.relief)}</button>
      </div>)}
     </div>
     <div className="work-craft">
      {current && job && <div className="work-line" role="status">
        <strong>{current.name} 진행 중 · {c.activity!.totals.bouts} / {job.count}회</strong>
        <button className="btn" disabled={busy} onClick={() => run(api.stopActivity)}>작업 중지</button>
      </div>}
      {c.activity && !job && !enhancing && <p className="muted">{field ? '마을로 귀환한 뒤 이용하세요.' : '훈련을 마친 뒤 입문하거나 작업할 수 있습니다.'}</p>}
      <div className="work-tabs work-crafts">
        {LIFE.map(s => {
          const Icon = icons[s.id];
          const known = c.skills.find(k => k.skillId === s.id);
          return <button className="chip-btn" type="button" key={s.id} aria-pressed={chosen === s.id}
            onClick={() => { choose(s.id); setError(''); setBatch(1); }}>
            <Icon size={18} aria-hidden="true" />{s.name}
            <small>{s.id === 'farming' && ripe > 0 ? ko.workshop.garden.waiting(ripe) : known ? (activeSkill(known) ? '활성' : '보유') : '입문'}</small>
          </button>;
        })}
      </div>
      {!enhancing && <div className="work-line">
        <strong>{def.mentor}</strong>
        {skill && <span className="num">숙련 {prof.toFixed(1)} / 1,000</span>}
      </div>}
      {chosen === 'smithing' && <div className="work-tabs" role="group" aria-label={def.name}>
        {[false, true].map(on => <button key={String(on)} type="button" className="chip-btn" aria-pressed={anvil === on}
          onClick={() => { setAnvil(on); setError(''); }}>{on ? ko.workshop.enhance.title : ko.workshop.forge}</button>)}
      </div>}
      {!enhancing && <p>{hints[chosen]}</p>}
      {makesGear && !enhancing && <p className="muted">{ko.workshop.lines(openFloor + 1)}</p>}
      {!enhancing && <p className="work-perk">공용 슬롯 {slotCost}칸 · {def.passive} {lifePercent(chosen, prof).toFixed(1)}% → 최대 {def.max}%</p>}
      {!enhancing && lessons}
      {error && <StatusLine tone="danger" role="alert">{error}</StatusLine>}
      {enhancing ? <Anvil key={sent} c={c} first={sent} busy={busy} away={field ? '마을로 귀환한 뒤 이용하세요.' : data?.battleId ? ko.equipment.lockedWhileFighting : null} onStrike={act}>{lessons}</Anvil> : chosen === 'farming' ? c.garden && <Garden c={c} busy={busy} away={field ? '마을로 귀환한 뒤 이용하세요.' : data?.battleId ? ko.equipment.lockedWhileFighting : null} onAct={act} /> : <>
      <div className="work-line">
        {chosen === 'smithing' && <label>무기 <select className="select" value={weapon} onChange={e => setWeapon(e.target.value)}>
          {FORGE.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>}
        <label>연속 작업 <select className="select" value={batch} onChange={e => setBatch(Number(e.target.value))}>
          {Array.from({length: 24}, (_, i) => <option key={i} value={i+1}>{i+1}회</option>)}
        </select></label>
      </div>
      <p className="muted">제작법과 낚시법은 추가 슬롯을 쓰지 않습니다. 접속을 종료해도 진행됩니다. 매회 완성 시 재료를 소모하며 중지하면 미완성 회차의 시간만 사라집니다.</p>
      {shown.map(line)}
      {!shown.length && <p className="muted">{ko.workshop.nothing}</p>}
      {rest.length > 0 && <button type="button" className="btn work-more" data-kind="quiet" aria-expanded={book} onClick={() => openBook(!book)}>
        {ko.workshop.more(rest.length)}<ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" /></button>}
      {book && rest.map(line)}
      </>}
     </div>
    </div>
  </Plate>;
}
