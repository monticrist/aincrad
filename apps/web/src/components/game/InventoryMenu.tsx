import { MEALS } from '@aincrad/game-data/public';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Backpack, Check, ChevronRight, FlaskConical, Gem, MapPin, Package, ScrollText, Shirt, Sparkles, Sword, Swords, UserRound, UsersRound, Wind } from 'lucide-react';
import { ko, type CharacterView, type ErrandMarkView, type InventoryItemView, type SkillView } from '@aincrad/shared';
import { getSkill } from '@aincrad/game-data/public';
import { AvatarPreview, CapePicker, useCape } from './AvatarPreview.tsx';
import { errandCount } from './ErrandMarks.tsx';
import { armorLook, capeNames } from './hunterRig.ts';
import { ItemStats, levelShort } from '../../pages/EquipmentPage.tsx';
import { fmt } from '../../lib/format.ts';
import '../../styles/inventory-menu.css';

const tabs = [
  { id:'items', label:'Items', title:'소지품', icon:Backpack },
  { id:'skills', label:'Skills', title:'스킬', icon:Swords },
  { id:'gear', label:'Equipment', title:'장비', icon:Sword },
] as const;
type Tab = typeof tabs[number]['id'];
type Entry = { key:string; name:string; icon:typeof Sword; item?:InventoryItemView; skill?:SkillView };
const itemEntry=(item:InventoryItemView):Entry=>({
  key:item.id, name:item.nameKo, item,
  icon:item.weapon?Sword:item.armor?Shirt:item.kind==='consumable'?FlaskConical:Gem,
});

export function InventoryMenu({c,items,errands,busy,away,locked,eat,sell,equip}:{
  c:CharacterView;items:InventoryItemView[];errands:ErrandMarkView[];busy:boolean;away:string|null;locked:string|null;
  eat:(item:InventoryItemView)=>void; sell:(item:InventoryItemView)=>void;equip:(item:InventoryItemView)=>void;
}) {
  const [tab,setTab]=useState<Tab>('items');
  const [key,setKey]=useState('');
  const [previewKey,setPreviewKey]=useState('');
  const select=(id:string)=>{setKey(id);setPreviewKey(id);};
  const [angle,rotate]=useState(330);
  const wardrobe=useCape(c);
  const list=useRef<HTMLDivElement>(null);
  const weapon=items.find(i=>i.equippedSlot==='weapon');
  const armor=items.find(i=>i.equippedSlot==='armor');
  const entries:Entry[]=tab==='skills'?c.skills.map(skill=>{
    const def=getSkill(skill.skillId);
    return {key:skill.skillId,name:def?.nameKo??skill.skillId,icon:def?.weapon?Swords:Sparkles,skill};
  }):tab==='items'?items.map(itemEntry):[
    ...items.filter(i=>i.weapon||i.armor).map(itemEntry),
    {key:'cape',name:'망토',icon:Wind},
  ];
  const selected=entries.find(e=>e.key===key)??(!key&&tab==='items'?entries.find(e=>e.item?.equippedSlot==='weapon'):undefined)??entries[0];
  const it=selected?.item;
  const skill=selected?.skill;
  const Icon=selected?.icon??Backpack;
  const index=selected?entries.indexOf(selected):0;
  const page=Math.floor(index/12)*12;
  const preview=it?.id===previewKey&&!it.equippedSlot&&(it.weapon||it.armor);
  const armorId=preview&&it?.armor?it.itemId:armor?.itemId;
  const cannot=locked??(it&&!it.equippedSlot?levelShort(it,c.level):null);
  const show=(t:Tab)=>{setTab(t);select('');};
  useEffect(()=>{
    const active=list.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if(active&&list.current) list.current.scrollTop=active.offsetTop-(list.current.clientHeight-active.offsetHeight)/2;
  },[tab,selected?.key]);
  const menu=tabs.find(t=>t.id===tab)!;
  return <section className="saom" aria-label="플레이어 메뉴">
    <div className="saom-sheet">
      <h2>{c.name}</h2>
      <div className="saom-orbit">
        <AvatarPreview angle={angle} rotate={rotate} weapon={preview&&it?.weapon?it.weapon.type:weapon?.weapon?.type??null}
          outfit={{armor:armorLook(armorId),cape:wardrobe.cape}}/>
        {Array.from({length:12},(_,i)=>{
          const entry=entries[page+i],theta=(i+8)*Math.PI/6;
          const style={left:(50+44*Math.sin(theta))+'%',top:(50-44*Math.cos(theta))+'%'};
          return entry?<button key={i} className="saom-dot" style={style} aria-label={entry.name+' 선택'} title={entry.name}
            aria-pressed={entry===selected} onClick={()=>select(entry.key)}/>:<i key={i} className="saom-dot" style={style} aria-hidden="true"/>;
        })}
        <small>{preview?'착용 미리보기':'↔ 360°'}</small>
      </div>
      <div className="saom-info" aria-live="polite">
        <strong><i><Icon/></i>{selected?.name??menu.title}</strong>
        {it?<><p>{it.descKo}</p><ItemStats it={it} bag={items}/>
          {errands.filter(e=>e.items.some(w=>w.itemId===it.itemId)).map(e=><p key={e.id} className="saom-wanted">
            <Package aria-hidden="true"/><span>{ko.errand.wanted(e.nameKo,errandCount(e))}</span></p>)}
          <div className="saom-actions">
            {(it.weapon||it.armor)&&<button disabled={busy||!!cannot} onClick={()=>{
              setKey(it.id);
              setPreviewKey('');
              equip(it);
            }}>{it.equippedSlot?ko.equipment.unequip:ko.equipment.equip}</button>}
            {MEALS.some(m=>m.id===it.itemId)&&<button disabled={busy||!!away||(c.stress??0)<=0} onClick={()=>eat(it)}>
              {'\uBA39\uAE30 \u00B7 \uC2A4\uD2B8\uB808\uC2A4 '}{c.stress??0}</button>}
            {it.sell>0&&!it.equippedSlot&&<button disabled={busy||!!away} title={away??undefined}
              onClick={()=>sell(it)}>{it.quantity>1?ko.inventory.sellAll:ko.inventory.sell} · {fmt(it.sell*it.quantity)} 콜</button>}
          </div>
          {cannot&&(it.weapon||it.armor)&&<small>{cannot}</small>}
        </>:skill?<><p>숙련도 {skill.proficiency.toFixed(1)} · {skill.slot===null?'미장착':'장착 중'}</p>
          {skill.unlockedSwordSkills.length>0&&<p>습득한 소드스킬 {skill.unlockedSwordSkills.length}개</p>}
          <Link to="/skills">스킬 관리 <ChevronRight/></Link></>:selected?.key==='cape'?<CapePicker {...wardrobe}/>:<p>{ko.inventory.empty}</p>}
      </div>
    </div>
    <div className="saom-rail">
      <button type="button" title="소지품으로" aria-label="소지품으로" onClick={()=>show('items')}><UserRound/></button>
      <Link to="/party" aria-label="파티" title="파티"><UsersRound/></Link>
      <Link to="/quests" aria-label="퀘스트" title="퀘스트"><ScrollText/></Link>
      <Link to="/world" aria-label="월드맵" title="월드맵"><MapPin/></Link>
    </div>
    <div className="saom-categories">
      {tabs.map(t=><button key={t.id} aria-label={t.title} aria-pressed={tab===t.id} onClick={()=>show(t.id)}>
        <i><t.icon/></i><span>{t.label}</span></button>)}
    </div>
    <div className="saom-list" aria-label={menu.title} ref={list}>
      {entries.map(e=><button type="button" className="item-row" key={e.key} aria-pressed={selected===e} onClick={()=>select(e.key)}>
        <i><e.icon/></i><span>{e.name}</span>
        {e.item?.equippedSlot?<Check aria-label="장착 중"/>:e.item?<small>×{fmt(e.item.quantity)}</small>:e.skill?<small>{e.skill.proficiency.toFixed(1)}</small>:<small>{capeNames[wardrobe.cape]}</small>}
      </button>)}
      {!entries.length&&<p>{ko.inventory.empty}</p>}
    </div>
  </section>;
}
