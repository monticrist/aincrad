// Reproducible, paired-seed benchmark. Does not mutate BALANCE, player saves, or production DB.
// Everybody fights by the server's rules (`liveState`; careers take them from the engine itself).
import { writeFileSync } from 'node:fs';
import { NPC_ADVENTURERS,HUNTING_AREAS } from '@aincrad/game-data';
import { STATUS_DEFINITIONS,STATUS_IDS } from '@aincrad/shared';
import { Rng,deriveSeed,startingAttributes,simulateHunting,DEFAULT_POLICY,createNpcCareer,advanceNpcCareer } from '@aincrad/game-engine';
import { liveState } from '../packages/game-engine/test/hunting-helpers.ts';
const seeds=Number(process.argv[2]??64), careerMinutes=Number(process.argv[3]??240), output=process.argv[4]??'status-balance-report.json';
if(!Number.isInteger(seeds)||seeds<1||seeds>2000||!Number.isInteger(careerMinutes)||careerMinutes<1||careerMinutes>10080)throw Error('Usage: npm run balance:status -- [seeds 1..2000] [career minutes 1..10080] [output path]');
const rounded=x=>Number(x.toFixed(4));
const mean=(sum,n)=>rounded(sum/Math.max(1,n));
function interval(k,n){
  const p=k/n,z=1.96,den=1+z*z/n,center=(p+z*z/(2*n))/den,half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/den;
  return [rounded(Math.max(0,center-half)),rounded(Math.min(1,center+half))];
}
const presets={baseline:[],counter:['counterattacker','analyst'],heavy:['heavyHitter','rival'],cautious:['survivalist','cautious'],varied:['unorthodox','dancer'],parry:['deflector','pragmatist']};
const scenarios=[
  {id:'west-novice',areaId:'f1-west-field',level:1,prof:50,weapon:'smallSword',armorDef:2,bouts:24},
  {id:'forest-intermediate',areaId:'f1-horunka-forest',level:3,prof:100,weapon:'smallSword',armorDef:3,bouts:48},
  {id:'ruins-intermediate',areaId:'f1-labyrinth-outskirts',level:5,prof:180,weapon:'ironSword',armorDef:4,bouts:48},
];
function addStatus(out,before,after){
  for(const id of STATUS_IDS){
    const source=STATUS_DEFINITIONS[id].source;
    const delta=source.kind==='attribute'?after.attributes[source.key]-before.attributes[source.key]
      :source.kind==='mastery'?(after.familiarity.abilityPractice?.[source.key]?.value??0)-(before.familiarity.abilityPractice?.[source.key]?.value??0):0;
    if(source.kind!=='planned')out[id]=(out[id]??0)+delta;
  }
}
const field=[];
for(const sc of scenarios)for(const [profile,features] of Object.entries(presets)){
  let death=0,returning=0,escaped=0,kills=0,xp=0,damage=0,potions=0,minimumHp=0,breaks=0,steps=0,acquired=0;
  const status={},techniques={};
  for(let i=0;i<seeds;i++){
    const seed=deriveSeed(193, i);
    const initial=liveState({...sc,potions:6,crystals:1});
    initial.attributes=startingAttributes(initial.weapon.type,new Rng(deriveSeed(seed,4)));
    // Recompute HP after changing the starting attribute sample.
    const orig=liveState({...sc,attrs:initial.attributes});
    initial.hp=initial.maxHp=orig.maxHp;
    initial.features=[...features];
    const r=simulateHunting(initial,HUNTING_AREAS[sc.areaId],DEFAULT_POLICY,sc.bouts,seed);
    if(!Number.isFinite(r.state.hp)||r.state.hp<0||r.state.hp>r.state.maxHp)throw Error('invalid field HP '+sc.id);
    death+=+(r.outcome==='dead');returning+=+(r.outcome==='withdrawn'||r.state.phase==='returning');escaped+=+(r.outcome==='escaped');
    kills+=Object.values(r.kills).reduce((a,b)=>a+b,0);xp+=r.xpGained;damage+=r.damageTaken;potions+=r.potionsUsed;
    minimumHp+=r.minHpFraction;breaks+=r.breaks;steps+=r.boutsUsed;acquired+=r.state.familiarity.featureHistory?.acquired.length??0;
    for(const [id,v] of Object.entries(r.attackStats))techniques[id||'basic']=(techniques[id||'basic']??0)+v.uses;
    addStatus(status,initial,r.state);
  }
  field.push({scenario:sc.id,profile,seeds,deathRate:mean(death,seeds),death95CI:interval(death,seeds),
    returnRate:mean(returning,seeds),escapeRate:mean(escaped,seeds),killsPerBout:mean(kills,steps),xpPerBout:mean(xp,steps),
    damagePerBout:mean(damage,steps),potionsPerTrial:mean(potions,seeds),meanMinHp:mean(minimumHp,seeds),breaksPerTrial:mean(breaks,seeds),
    meanAcquired:mean(acquired,seeds),meanBouts:mean(steps,seeds),techniqueUses:techniques,
    statusGain:Object.fromEntries(Object.entries(status).map(([k,v])=>[k,mean(v,seeds)]))});
}
const careers=[];
const careerSeeds=Math.min(seeds,16);
for(const npc of NPC_ADVENTURERS)for(const profile of ['baseline','authored']){
  let deaths=0,kills=0,col=0,level=0,prof=0,steps=0,known=0,acquired=0;
  const actions={},status={},destinations={};
  for(let i=0;i<careerSeeds;i++){
    const initial=createNpcCareer(npc);initial.rngState=deriveSeed(npc.seed,151,i);
    if(profile==='baseline')initial.hunt.features=[];
    let c=initial;
    for(let t=0;t<careerMinutes&&c.activity!=='dead';t++){
      c=advanceNpcCareer(c,npc);
      if(!Number.isFinite(c.hunt.hp)||c.hunt.hp<0||c.hunt.hp>c.hunt.maxHp||c.col<0||c.hunt.potions<0)throw Error('invalid career '+npc.id);
      actions[c.lastAction]=(actions[c.lastAction]??0)+1;
    }
    deaths+=+(c.activity==='dead');kills+=c.kills;col+=c.col;level+=c.hunt.level-initial.hunt.level;
    prof+=(c.hunt.weaponSkill?.proficiency??0)-(initial.hunt.weaponSkill?.proficiency??0);
    steps+=c.steps;known+=Object.keys(c.hunt.knowledge??{}).length;acquired+=c.hunt.familiarity.featureHistory?.acquired.length??0;
    for(const [id,n] of Object.entries(c.visits))destinations[id]=(destinations[id]??0)+n;
    addStatus(status,initial.hunt,c.hunt);
  }
  careers.push({npc:npc.nameKo,profile,replicates:careerSeeds,minutes:careerMinutes,deathRate:mean(deaths,careerSeeds),death95CI:interval(deaths,careerSeeds),
    kills:mean(kills,careerSeeds),col:mean(col,careerSeeds),levelGain:mean(level,careerSeeds),proficiencyGain:mean(prof,careerSeeds),
    knownFragments:mean(known,careerSeeds),meanAcquired:mean(acquired,careerSeeds),meanSteps:mean(steps,careerSeeds),actions,destinations,
    statusGain:Object.fromEntries(Object.entries(status).map(([k,v])=>[k,mean(v,careerSeeds)]))});
}
const report={version:1,seeds,careerSeeds,careerMinutes,notes:['Same starting stats and random seed within each paired scenario. RNG streams diverge naturally after different actions.',
  'Baseline is current engine without traits, NOT the previous commit. Field trials end on withdrawal/death; player level-up packages are not auto-selected. NPC careers apply real packages.',
  'Death intervals are Wilson 95% per profile, not a significance test for paired differences. No target mortality rate is asserted.'],field,careers};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.table(field.map(({scenario,profile,deathRate,returnRate,killsPerBout,xpPerBout,damagePerBout,potionsPerTrial,breaksPerTrial})=>({scenario,profile,deathRate,returnRate,killsPerBout,xpPerBout,damagePerBout,potionsPerTrial,breaksPerTrial})));
console.table(careers.map(({npc,profile,deathRate,kills,col,levelGain,proficiencyGain,knownFragments,meanAcquired})=>({npc,profile,deathRate,kills,col,levelGain,proficiencyGain,knownFragments,meanAcquired})));
console.log('Detailed JSON:',output);
