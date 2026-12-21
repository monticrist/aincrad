import { spatialRating, type Attributes } from '@aincrad/shared';
import { BALANCE } from '@aincrad/game-data/public';
const base= BALANCE.creation.baseAttribute;
/** Combat outcomes combine capacities rather than reading dedicated action statistics. */
export function hitRating(a:Attributes):number{return .5*a.accuracy+.3*a.parrying+.2*a.evasion;}
export function parryRating(a:Attributes):number{return .6*a.reaction+.25*a.accuracy+.15*a.parrying;}
export function evadeRating(a:Attributes):number{return .45*a.agility+.35*a.reaction+.2*a.evasion;}
export function guardActionRating(a:Attributes):number{return .4*a.judgment+.35*a.guarding+.25*a.evasion;}
export function escapeRating(a:Attributes):number{return .5*a.agility+.3*a.judgment+.2*a.evasion;}
export function awarenessRating(a:Attributes):number{return spatialRating(a);}
export function selfCareMultiplier(a:Attributes):number{return Math.min(1.25,Math.max(.85,1+.015*(a.concealment-base)));}
export function handlingMultiplier(a:Attributes,strengthScale:number):number{return Math.min(1.2,Math.max(.8,1-.4*strengthScale*(a.strength-base)));}
