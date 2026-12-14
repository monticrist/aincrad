import type { AbilityPractice } from './abilities.ts';
export const PARTY_ORDERS=['formation','relayReady','coverHealthy','adaptive'] as const;
export type PartyOrder=typeof PARTY_ORDERS[number];
export const PARTY_ORDER_INFO:Record<PartyOrder,{name:string;description:string;leadership:number;planning:number}>={
  formation:{name:'기본 대형',description:'기존 교대 순서를 유지합니다.',leadership:0,planning:0},
  relayReady:{name:'위협 시 빠른 교대',description:'공격받는 아군의 교대 요청에 가장 먼저 준비되는 후보를 우선합니다.',leadership:1,planning:0},
  coverHealthy:{name:'위기 시 건강한 보호자',description:'기존 보호 조건을 만족한 후보 중 체력 비율이 높은 아군을 우선합니다.',leadership:2,planning:0},
  adaptive:{name:'조건부 복합 지휘',description:'위협 시 빠른 교대와 위기 시 건강한 보호를 함께 사용합니다.',leadership:3,planning:1},
};
export function canUsePartyOrder(order:PartyOrder,practice:AbilityPractice|undefined,leader:boolean):boolean{
  if(order==='formation')return true;
  const req=PARTY_ORDER_INFO[order];
  return leader && !!req && (practice?.leadership?.value??0)>=req.leadership && (practice?.tacticalPlanning?.value??0)>=req.planning;
}
export function effectivePartyOrder(order:PartyOrder|undefined,practice:AbilityPractice|undefined,leader:boolean):PartyOrder{
  return order&&canUsePartyOrder(order,practice,leader)?order:'formation';
}
