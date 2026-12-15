import { FEATURES, FEATURE_CONFLICTS, STATUS_DEFINITIONS, type FeatureId, type FeatureHistory, type FeatureAction, type AttributeKey, type GrowthPackage } from '@aincrad/shared';
import { deriveSeed, Rng } from './rng.ts';

/** Frozen assignment pools: adding features does not reshuffle existing characters. */
const CORE_V1: readonly FeatureId[] = ["firstStrike","counterattacker","comboLover","heavyHitter","quickFinish","ironWall","deflector","dancer","duelist","gambler","opportunist","pressure"];
const SECONDARY_V1: readonly FeatureId[] = ["analyst","empiricist","intuitive","perfectionist","researcher","reviewer","pragmatist","unorthodox","cautious","switchLover","protector","commander","loneWolf","selfless","helper","rival","loyal","pioneer","survivalist","collector","tracker","wanderer","frugal","prepared","adventurous","negotiator","socialite","broker","leader","mediator","profitSeeker"];
export function compatibleFeatures(a: FeatureId,b: FeatureId): boolean {
  return a!==b && !FEATURE_CONFLICTS.some(([x,y])=>(a===x&&b===y)||(a===y&&b===x));
}
export function characterFeatures(seed: number, history?:FeatureHistory): FeatureId[] {
  const rng=new Rng(deriveSeed(seed,0xfea701));
  const core=rng.pick(CORE_V1);
  const features=[core,rng.pick(SECONDARY_V1.filter(x=>compatibleFeatures(core,x)))];
  for(const id of history?.acquired??[])if(features.length<4&&FEATURES[id]&&features.every(x=>compatibleFeatures(x,id)))features.push(id);
  return features;
}
/** Every innate pair the frozen pools can produce, with its exact probability. */
export function innateFeaturePairs(): { features: [FeatureId, FeatureId]; p: number }[] {
  return CORE_V1.flatMap((core) => {
    const second = SECONDARY_V1.filter((x) => compatibleFeatures(core, x));
    return second.map((x) => ({ features: [core, x] as [FeatureId, FeatureId], p: 1 / CORE_V1.length / second.length }));
  });
}
export function featurePreference(features: readonly FeatureId[] | undefined, action: FeatureAction): number {
  return Math.max(-6,Math.min(6,[...new Set(features??[])].reduce((s,id)=>s+(FEATURES[id]?.preferences[action]??0),0)));
}
export function developmentWeights(features: readonly FeatureId[]): Partial<Record<AttributeKey,number>> {
  const out: Partial<Record<AttributeKey,number>>={};
  for(const id of new Set(features)) for(const [key,value] of Object.entries(FEATURES[id].development)) {
    const source=STATUS_DEFINITIONS[key as keyof typeof STATUS_DEFINITIONS].source;
    if(source.kind==='attribute') out[source.key]=(out[source.key]??0)+value;
  }
  return out;
}
/** Select only from legal, equal-budget packages; no free stat gain. */
export function chooseFeatureGrowth(options: readonly GrowthPackage[], features: readonly FeatureId[], fallback: readonly AttributeKey[]=[]): GrowthPackage | undefined {
  const weights=developmentWeights(features);
  const score=(p:GrowthPackage)=>Object.entries(p.deltas).reduce((s,[k,v])=>{
    const i=fallback.indexOf(k as AttributeKey);
    return s+(v??0)*(4*(weights[k as AttributeKey]??0)+(i<0?0:fallback.length-i));
  },0);
  return [...options].sort((a,b)=>score(b)-score(a))[0];
}
export interface PreferredSkill { id:string; startupMs:number; power:number }
export function preferredTechnique<T extends PreferredSkill>(skills: readonly T[], features: readonly FeatureId[] | undefined, defaultId?:string, previousId?:string): T | undefined {
  if(!skills.length)return undefined;
  const short=featurePreference(features,'short'), heavy=featurePreference(features,'heavy'), variety=featurePreference(features,'variety');
  const min=Math.min(...skills.map(s=>s.startupMs)), max=Math.max(...skills.map(s=>s.startupMs));
  const low=Math.min(...skills.map(s=>s.power)), high=Math.max(...skills.map(s=>s.power));
  const score=(s:T)=>short*(max-s.startupMs)/Math.max(1,max-min)+heavy*(s.power-low)/Math.max(.01,high-low)
    +(previousId&&s.id!==previousId?variety:0)+(s.id===defaultId?0.01:0);
  return [...skills].sort((a,b)=>score(b)-score(a))[0];
}
export function featureDefersUnsafeCadence(features: readonly FeatureId[] | undefined): boolean {
  const hold=featurePreference(features,'hold');
  return hold>0 && hold>=featurePreference(features,'heavy')+featurePreference(features,'short')+featurePreference(features,'basic');
}
