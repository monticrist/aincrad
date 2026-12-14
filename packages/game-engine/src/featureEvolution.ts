import { FEATURES, type FeatureId, type FeatureHistory } from '@aincrad/shared';
import { compatibleFeatures } from './features.ts';

/** Thresholds are weighted meaningful encounters, not attack counts or minutes logged in. */
export const FEATURE_EVIDENCE_THRESHOLD:Partial<Record<FeatureId,number>>={
  survivalist:4, counterattacker:12, deflector:18, dancer:18, ironWall:18, opportunist:15,
  switchLover:16, protector:12, commander:20, unorthodox:18, cautious:12,
};
export const ACQUIRED_FEATURE_LIMIT=2;
const valid=(id:FeatureId)=>Object.prototype.hasOwnProperty.call(FEATURES,id);
export function evolveFeatures(current:readonly FeatureId[], previous:FeatureHistory|undefined,
  evidence:Iterable<FeatureId>, weight:number):{features:FeatureId[];history:FeatureHistory|undefined;gained?:FeatureId;replaced?:FeatureId}{
  const acquired=(previous?.acquired??[]).filter(valid);
  const innate=current.filter(id=>!acquired.includes(id));
  const features=[...current];
  if(!Number.isFinite(weight)||weight<=0)return {features,history:previous};
  const observed=[...new Set(evidence)].filter(id=>valid(id)&&FEATURE_EVIDENCE_THRESHOLD[id]!==undefined&&!features.includes(id)&&innate.every(x=>compatibleFeatures(x,id)));
  if(!observed.length)return {features,history:previous};
  const history:FeatureHistory={acquired:[...acquired],evidence:{...previous?.evidence},changes:[...previous?.changes??[]]};
  for(const id of observed){
    const threshold=FEATURE_EVIDENCE_THRESHOLD[id]!;
    history.evidence[id]=Math.min(2*threshold,(history.evidence[id]??0)+Math.min(1,weight));
  }
  const ready=observed.filter(id=>{
    const conflicts=history.acquired.filter(x=>!compatibleFeatures(x,id));
    const needsReplacement=history.acquired.length>=ACQUIRED_FEATURE_LIMIT||conflicts.length>0;
    return conflicts.length<=1&&(history.evidence[id]??0)>=FEATURE_EVIDENCE_THRESHOLD[id]!*(needsReplacement?2:1);
  }).sort((a,b)=>(history.evidence[b]??0)/FEATURE_EVIDENCE_THRESHOLD[b]!-(history.evidence[a]??0)/FEATURE_EVIDENCE_THRESHOLD[a]!||a.localeCompare(b));
  const gained=ready[0];
  if(!gained)return {features,history};
  const replaced=history.acquired.find(x=>!compatibleFeatures(x,gained))??(history.acquired.length>=ACQUIRED_FEATURE_LIMIT?history.acquired[0]:undefined);
  history.acquired=history.acquired.filter(x=>x!==replaced).concat(gained);
  // A replacement must earn all of its new evidence again; avoid immediate oscillation.
  history.evidence={};
  history.changes=[...history.changes,{gained,...(replaced?{replaced}:{})}].slice(-12);
  return {features:[...innate,...history.acquired],history,gained,replaced};
}
