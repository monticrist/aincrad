import type { BattleEventView, BattleTrajectoryView } from '@aincrad/shared';
import type { StageActor } from './sampler.ts';
import type { TelegraphSpan } from '../telegraph.ts';
export type IllfangTimeline = Map<string,{spans:TelegraphSpan[];phases:BattleEventView[];preps:BattleEventView[]}>;
export function indexIllfangTimeline(spans:readonly TelegraphSpan[],events:readonly BattleEventView[]):IllfangTimeline;
export function supportsIllfang(actor:StageActor,index:IllfangTimeline,tick:number):boolean;
export function selectIllfangPose(actor:StageActor,index:IllfangTimeline,tick:number,tickMs:number,strikeProgress:(tr:BattleTrajectoryView,tick:number)=>number):{clip:string;time:number;loop?:boolean};
