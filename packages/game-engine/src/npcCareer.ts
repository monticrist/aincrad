import { BALANCE, HUNTING_AREAS, getHuntingArea, getItem, weaponSkillFor, type HuntingAreaDef, type NpcAdventurerDef } from '@aincrad/game-data';
import type { FeatureId, HuntingPolicy } from '@aincrad/shared';
import { adventurer } from './adventurers.ts';
import { stressOf, townRelief } from './psyche.ts';
import { huntRules, simulateHunting, type HuntState } from './hunting.ts';
import { headFor, nearestTown, townKnown } from './roads.ts';
import { simulateTraining } from './activity.ts';
import { maxHpFor } from './character.ts';
import { chooseFeatureGrowth, preferredTechnique } from './features.ts';
import { generateGrowthOptions, applyGrowth } from './growth.ts';
import { unlockedSwordSkills } from './proficiency.ts';
import { deriveSeed, Rng } from './rng.ts';

export const NPC_CAREER_STEP_MS=60_000;
const EXPEDITION_LIMIT=16;
export interface NpcCareer {
  version:1;
  activity:'town'|'training'|'hunting'|'dead';
  areaId:string|null;
  hunt:HuntState;
  rngState:number;
  steps:number;
  expeditionBouts:number;
  col:number;
  kills:number;
  visits:Record<string,number>;
  lastAction:'created'|'train'|'hunt'|'rest'|'return'|'dead';
}
export function createNpcCareer(n:NpcAdventurerDef):NpcCareer {
  const a=adventurer(n);
  return {version:1,activity:'town',areaId:null,rngState:deriveSeed(n.seed,0x4e5043),steps:0,expeditionBouts:0,
    col:0,kills:0,visits:{},lastAction:'created',
    hunt:{features:a.features,level:n.level,xp:0,hp:a.hp,maxHp:a.hp,attributes:a.attributes,
      familiarity:{weapons:{},patterns:{}},weapon:a.weapon,weaponDurability:BALANCE.weapon.maxDurability,armorDef:a.armorDef,
      weaponSkill:{id:weaponSkillFor(n.weapon),proficiency:n.proficiency,recent:{}},searching:null,hiding:null,
      potions:3,crystals:0,phase:'hunting',returnLeft:0,hotMs:0,hotRate:0,knowledge:{},knowledgeCounts:{}}};
}
const has=(f:readonly FeatureId[],...ids:FeatureId[])=>ids.some(id=>f.includes(id));

/** Only public area risk and personal experience; never inspect hidden spawn statistics to choose a destination.
 * V1 solo expeditions never enter a publicly high/immediate-risk area. */
export function chooseNpcArea(c:NpcCareer, areas:readonly HuntingAreaDef[], floor:number):HuntingAreaDef|undefined {
  const f=c.hunt.features??[];
  const cautious=has(f,'survivalist','cautious','prepared','ironWall');
  const explore=has(f,'pioneer','wanderer','adventurous','tracker','collector','researcher');
  const eligible=areas.filter(a=>a.floor<=floor&&(a.risk==='low'||(a.risk==='uncertain'&&c.hunt.level>=3&&!cautious)));
  const score=(a:HuntingAreaDef)=>{
    const visits=c.visits[a.id]??0;
    const learned=c.hunt.knowledge?.[`map:${a.id}:visited`];
    return (a.risk==='low'?4:0)+(explore?(!learned?6:0)+4/(1+visits):Math.min(2,visits))
      +(has(f,'duelist','gambler','adventurous')&&a.risk==='uncertain'?5:0);
  };
  return [...eligible].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
}
export function npcCareerPolicy(features:readonly FeatureId[]):HuntingPolicy {
  const cautious=has(features,'survivalist','cautious','prepared','ironWall');
  return {potionAt:cautious?65:55,disengageAt:cautious?55:45,retreatAt:cautious?45:35,crystalAt:null,
    swordSkills:has(features,'firstStrike','heavyHitter','pressure')&&!cautious?'aggressive':'balanced',
    lowHpSwordSkills:'opportunistic',groupSearch:'cautious',engage:'avoidStrong',rest:'mid',
    // A career expedition is a dozen minutes long and ends in town, where stress eases; it needs no camp.
    recoverIn:'town',breakAt:null,
    ...(has(features,'counterattacker')?{interrupt:true}:{})};
}
function grow(c:NpcCareer,n:NpcAdventurerDef,levels:readonly number[]){
  for(const level of levels){
    const opts=generateGrowthOptions(new Rng(deriveSeed(n.seed,0x67726f77,level)));
    const selected=chooseFeatureGrowth(opts,c.hunt.features??[],n.focus);
    if(selected)c.hunt.attributes=applyGrowth(c.hunt.attributes,selected);
  }
  c.hunt.maxHp=maxHpFor(c.hunt.level,c.hunt.attributes);
  c.hunt.hp=Math.min(c.hunt.hp,c.hunt.maxHp);
}
function town(c:NpcCareer){
  c.activity='town';c.areaId=null;c.expeditionBouts=0;c.hunt.phase='hunting';
  c.hunt.returnLeft=0;c.hunt.hotMs=0;c.hunt.hotRate=0;delete c.hunt.walk;
}
/** One authoritative minute of NPC activity. One real training bout or one field bout;
 * unused field time is travel/downtime. No account rewards, free XP or simulated party copies. */
export function advanceNpcCareer(initial:NpcCareer,n:NpcAdventurerDef,areas:readonly HuntingAreaDef[]=Object.values(HUNTING_AREAS)):NpcCareer {
  if(initial.activity==='dead')return initial;
  if(initial.hunt.hp<=0)return {...initial,activity:'dead',lastAction:'dead'};
  const c=structuredClone(initial);
  const h=c.hunt,f=h.features??[];
  c.steps++;
  if(c.activity==='town'||c.activity==='training'){
    // A minute safe in town relieves stress (separately from HP); a strained NPC stays in town until it has rested.
    if(h.familiarity.psyche)h.familiarity={...h.familiarity,psyche:townRelief(h.familiarity.psyche,NPC_CAREER_STEP_MS)};
    if(stressOf(h.familiarity.psyche)>BALANCE.psyche.npcRestAbove){c.activity='town';c.lastAction='rest';return c;}
    if(h.hp<h.maxHp){
      h.hp=Math.min(h.maxHp,h.hp+Math.max(1,Math.ceil(h.maxHp*.25)));
      c.lastAction='rest';return c;
    }
    // Same free town repair rule as player inventory.
    h.weaponDurability=BALANCE.weapon.maxDurability;
    const price=getItem('healingPotion')?.buy??50;
    const target=has(f,'frugal')?1:3;
    const buy=Math.max(0,Math.min(target-h.potions,Math.floor(c.col/price)));
    h.potions+=buy;c.col-=buy*price;
    // Training is finite: the same game cap as players, with a trait-dependent cadence.
    const trainingBias=has(f,'perfectionist','researcher','reviewer','analyst','rival');
    const eligibleTraining=h.weaponSkill&&(h.level<BALANCE.training.xpLevelCap||h.weaponSkill.proficiency<BALANCE.training.proficiencyCap);
    if(eligibleTraining&&h.weaponSkill&&(trainingBias||c.steps%4===0)){
      const skill=preferredTechnique(unlockedSwordSkills(h.weaponSkill.id,h.weaponSkill.proficiency),f);
      const r=simulateTraining({level:h.level,xp:h.xp,attributes:h.attributes,familiarity:h.familiarity,skill:h.weaponSkill,swordSkillId:skill?.id},1,c.rngState);
      h.level=r.level;h.xp=r.xp;h.attributes=r.attributes;h.familiarity=r.familiarity;h.weaponSkill={...h.weaponSkill,proficiency:r.proficiency,recent:r.recent};
      c.rngState=r.rngState;grow(c,n,r.levelsGained);c.activity='training';c.lastAction='train';return c;
    }
    const selected=chooseNpcArea(c,areas,n.floor);
    if(!selected){c.activity='town';c.lastAction='rest';return c;}
    c.activity='hunting';c.areaId=selected.id;c.visits[selected.id]=(c.visits[selected.id]??0)+1;
    // They meet what the players meet, under the same rules.
    Object.assign(h,huntRules());
  }
  const area=areas.find(a=>a.id===c.areaId)??getHuntingArea(c.areaId??'');
  if(!area){town(c);c.lastAction='return';return c;}
  if(c.expeditionBouts>=EXPEDITION_LIMIT&&h.phase!=='returning'){
    const home=nearestTown(area,id=>townKnown(id,fact=>h.knowledge?.[fact]));
    h.phase='returning';h.walk=headFor(home.town);h.returnLeft=home.bouts;
  }
  const r=simulateHunting(h,area,npcCareerPolicy(f),1,c.rngState);
  c.hunt=r.state;c.rngState=r.rngState;c.col+=r.col;c.kills+=Object.values(r.kills).reduce((a,b)=>a+b,0);
  c.expeditionBouts++;c.lastAction='hunt';
  grow(c,n,r.levelsGained);
  if(r.outcome==='dead'){c.activity='dead';c.lastAction='dead';return c;}
  if(r.outcome==='withdrawn'||r.outcome==='escaped'){town(c);c.lastAction='return';}
  return c;
}
