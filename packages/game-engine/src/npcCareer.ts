import { BALANCE, HUNTING_AREAS, getHuntingArea, getItem, weaponSkillFor, type HuntingAreaDef, type NpcAdventurerDef } from '@aincrad/game-data';
import type { FeatureId, HuntingPolicy } from '@aincrad/shared';
import { adventurer } from './adventurers.ts';
import { stressOf, townRelief } from './psyche.ts';
import { huntRules, simulateHunting, type HuntState } from './hunting.ts';
import { townFragment } from './knowledge.ts';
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
  /** minutes of its own life at home before it goes out again; the next step takes them in at once */
  home?:number;
  /** how often it came home by a hair's breadth: by crystal, or with next to no HP left */
  scares?:number;
}
/** How long after a step the next one is due: a minute, and the time it spends at home in between. */
export const npcStepMs=(c:NpcCareer)=>NPC_CAREER_STEP_MS*(1+(c.home??0));
/** It has what it wanted (A53): it stays in practice, but no longer grows. So people stay as different as they are. */
export const hasSettled=(n:NpcAdventurerDef,level:number)=>level>=n.reach;
export function createNpcCareer(n:NpcAdventurerDef):NpcCareer {
  const a=adventurer(n);
  return {version:1,activity:'town',areaId:null,rngState:deriveSeed(n.seed,0x4e5043,...(n.life?[n.life]:[])),steps:0,expeditionBouts:0,
    col:0,kills:0,visits:{},lastAction:'created',
    hunt:{features:a.features,level:n.level,xp:0,hp:a.hp,maxHp:a.hp,attributes:a.attributes,
      familiarity:{weapons:{},patterns:{}},weapon:a.weapon,weaponDurability:BALANCE.weapon.maxDurability,armorDef:a.armorDef,
      weaponSkill:{id:weaponSkillFor(n.weapon),proficiency:n.proficiency,recent:{}},searching:null,hiding:null,
      potions:3,crystals:0,phase:'hunting',returnLeft:0,hotMs:0,hotRate:0,
      // it knows the way home
      knowledge:{[townFragment(n.home)]:'verified'},knowledgeCounts:{[townFragment(n.home)]:1}}};
}
const has=(f:readonly FeatureId[],...ids:FeatureId[])=>ids.some(id=>f.includes(id));

/** The grounds somebody of this town calls their own: those beside it. Where every one of them is too dangerous to enter alone, it is
 * the ground from which the way there leads. */
export function homeGrounds(home:string,areas:readonly HuntingAreaDef[]):Set<string>{
  let own=areas.filter(a=>a.roads[0]?.town===home);
  const alone=(a:HuntingAreaDef)=>a.risk==='low'||a.risk==='uncertain';
  while(own.length&&!own.some(alone)){
    const before=new Set(own.flatMap(a=>a.trail?.from??[]));
    own=areas.filter(a=>before.has(a.id));
  }
  return new Set(own.map(a=>a.id));
}
/** Only public area risk and personal experience; never inspect hidden spawn statistics to choose a destination.
 * V1 solo expeditions never enter a publicly high/immediate-risk area. */
export function chooseNpcArea(c:NpcCareer, areas:readonly HuntingAreaDef[], floor:number, who?:Pick<NpcAdventurerDef,'home'|'way'>):HuntingAreaDef|undefined {
  const f=c.hunt.features??[];
  const cautious=has(f,'survivalist','cautious','prepared','ironWall');
  const explore=has(f,'pioneer','wanderer','adventurous','tracker','collector','researcher');
  // the grounds one lives next to are no unknown country, and come first
  const own=who?homeGrounds(who.home,areas):null;
  const near=(a:HuntingAreaDef)=>!!own?.has(a.id);
  const eligible=areas.filter(a=>a.floor<=floor&&(a.risk==='low'||(a.risk==='uncertain'&&(c.hunt.level>=3&&!cautious||c.hunt.level>=5&&near(a)))));
  const score=(a:HuntingAreaDef)=>{
    const visits=c.visits[a.id]??0;
    const learned=c.hunt.knowledge?.[`map:${a.id}:visited`];
    return (near(a)?6:0)+(who?.way==='front'&&a.risk==='uncertain'?12:0)+(a.risk==='low'?4:0)+(explore?(!learned?6:0)+4/(1+visits):Math.min(2,visits))
      +(has(f,'duelist','gambler','adventurous')&&a.risk==='uncertain'?5:0);
  };
  return [...eligible].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id))[0];
}
export function npcCareerPolicy(features:readonly FeatureId[]):HuntingPolicy {
  const cautious=has(features,'survivalist','cautious','prepared','ironWall');
  return {potionAt:cautious?65:55,disengageAt:cautious?55:45,retreatAt:cautious?45:35,crystalAt:BALANCE.npc.crystalAt,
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
/** Time spent at home for `minutes` out: what is left of its days, by its way of life. */
const atHome=(n:NpcAdventurerDef,minutes:number)=>Math.round(minutes*(1/BALANCE.npc.ways[n.way]-1));
function town(c:NpcCareer,n:NpcAdventurerDef){
  c.home=atHome(n,c.expeditionBouts);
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
  const away=c.home??0,settled=hasSettled(n,h.level);
  delete c.home;
  c.steps+=1+away;
  if(c.activity==='town'||c.activity==='training'){
    // A minute safe in town relieves stress (separately from HP); a strained NPC stays in town until it has rested.
    if(h.familiarity.psyche)h.familiarity={...h.familiarity,psyche:townRelief(h.familiarity.psyche,NPC_CAREER_STEP_MS*(1+away))};
    if(stressOf(h.familiarity.psyche)>BALANCE.psyche.npcRestAbove){c.activity='town';c.lastAction='rest';return c;}
    const healed=Math.max(1,Math.ceil(h.maxHp*.25));
    h.hp=Math.min(h.maxHp,h.hp+healed*away);
    if(h.hp<h.maxHp){
      h.hp=Math.min(h.maxHp,h.hp+healed);
      c.lastAction='rest';return c;
    }
    // Same free town repair rule as player inventory.
    h.weaponDurability=BALANCE.weapon.maxDurability;
    // It goes home for a repair long before that; should its weapon break all the same, it does not go out again without one.
    if(h.bare){
      delete h.bare;h.weapon=adventurer(n,c).weapon;
      h.weaponSkill=h.laidAside?.[weaponSkillFor(n.weapon)]??h.weaponSkill;delete h.laidAside;
    }
    const price=getItem('healingPotion')?.buy??50;
    const target=has(f,'frugal')?1:3;
    const buy=Math.max(0,Math.min(target-h.potions,Math.floor(c.col/price)));
    h.potions+=buy;c.col-=buy*price;
    // Its life comes before its purse: with the money for it, nobody goes out without a crystal.
    const crystal=getItem('teleportCrystal')?.buy;
    if(crystal&&!h.crystals&&c.col>=crystal){h.crystals=1;c.col-=crystal;}
    // Training is finite: the same game cap as players, with a trait-dependent cadence.
    const trainingBias=has(f,'perfectionist','researcher','reviewer','analyst','rival');
    const eligibleTraining=!settled&&h.weaponSkill&&(h.level<BALANCE.training.xpLevelCap||h.weaponSkill.proficiency<BALANCE.training.proficiencyCap);
    if(eligibleTraining&&h.weaponSkill&&(trainingBias||c.steps%4===0)){
      const skill=preferredTechnique(unlockedSwordSkills(h.weaponSkill.id,h.weaponSkill.proficiency),f);
      const r=simulateTraining({level:h.level,xp:h.xp,attributes:h.attributes,familiarity:h.familiarity,skill:h.weaponSkill,swordSkillId:skill?.id},1,c.rngState);
      h.level=r.level;h.xp=r.xp;h.attributes=r.attributes;h.familiarity=r.familiarity;h.weaponSkill={...h.weaponSkill,proficiency:r.proficiency,recent:r.recent};
      c.rngState=r.rngState;grow(c,n,r.levelsGained);c.activity='training';c.lastAction='train';c.home=atHome(n,1);return c;
    }
    const selected=chooseNpcArea(c,areas,n.floor,n);
    if(!selected){c.activity='town';c.lastAction='rest';return c;}
    c.activity='hunting';c.areaId=selected.id;c.visits[selected.id]=(c.visits[selected.id]??0)+1;
    // They meet what the players meet, under the same rules.
    Object.assign(h,huntRules());
  }
  const area=areas.find(a=>a.id===c.areaId)??getHuntingArea(c.areaId??'');
  if(!area){town(c,n);c.lastAction='return';return c;}
  if(c.expeditionBouts>=EXPEDITION_LIMIT&&h.phase!=='returning'){
    const home=nearestTown(area,id=>townKnown(id,fact=>h.knowledge?.[fact]));
    h.phase='returning';h.walk=headFor(home.town);h.returnLeft=home.bouts;
  }
  h.xpMult=settled?0:1;
  const r=simulateHunting(h,area,npcCareerPolicy(f),1,c.rngState);
  c.hunt=r.state;
  if(settled){
    c.hunt.attributes=h.attributes;
    if(c.hunt.weaponSkill&&h.weaponSkill)c.hunt.weaponSkill={...c.hunt.weaponSkill,proficiency:h.weaponSkill.proficiency};
  }
  c.rngState=r.rngState;c.col+=r.col;c.kills+=Object.values(r.kills).reduce((a,b)=>a+b,0);
  c.expeditionBouts++;c.lastAction='hunt';
  grow(c,n,r.levelsGained);
  if(r.outcome==='dead'){c.activity='dead';c.lastAction='dead';return c;}
  if(r.outcome==='withdrawn'||r.outcome==='escaped'){
    if(r.outcome==='escaped'||c.hunt.hp<=c.hunt.maxHp*BALANCE.npc.crystalAt/100)c.scares=(c.scares??0)+1;
    town(c,n);c.lastAction='return';
  }
  return c;
}
