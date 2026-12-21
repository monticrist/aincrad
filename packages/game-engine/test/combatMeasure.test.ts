import { SWORD_SKILLS } from '@aincrad/game-data';
import { describe, expect, it } from 'vitest';
import { effectiveMeasure, MEASURE_PROFILES, MEASURE_SKILLS } from '../src/combatMeasureProfiles.ts';
import { capsulesOverlap, conflicts, distanceState, expireReservations, poseReservations, readyCandidates, releaseAction, surfaceDistance, travelReservation } from '../src/combatMeasure.ts';
const field={w:20,h:20};
const travel=(owner:string,from:{x:number;y:number},to:{x:number;y:number},startMs=0,endMs=500)=>travelReservation({owner,action:'skill',phase:'entry',from,to,radius:.3,startMs,endMs});
describe('provisional combat measure primitives',()=>{
  it('shrinks excess room, not the physical minimum or attack distance',()=>{
    for(const weapon of Object.keys(MEASURE_PROFILES) as (keyof typeof MEASURE_PROFILES)[]) {
      const a=effectiveMeasure(weapon,0),b=effectiveMeasure(weapon,.5),c=effectiveMeasure(weapon,1);
      expect(a.width).toBe(a.noviceWidth);
      expect(b.width).toBeLessThan(a.width);
      expect(c.width).toBe(c.minWidth);
      expect(c.rear).toBe(c.minRear);
      expect(c.direct).toEqual(a.direct);
    }
  });
  it('covers every authored skill mapping with finite positive widths',()=>{
    expect(Object.keys(MEASURE_SKILLS).sort()).toEqual(SWORD_SKILLS.map(s => s.id).sort());
    for(const [id,skill] of Object.entries(MEASURE_SKILLS)) {
      const p=effectiveMeasure(skill.weapon,.7,id);
      expect(p.width).toBeGreaterThanOrEqual(p.minWidth);
      expect(p.width).toBeLessThanOrEqual(p.noviceWidth);
    }
    expect(()=>effectiveMeasure('dagger',.4,'sonicLeap')).toThrow();
  });
  it('makes a spear sweep wider than a thrust at every mastery',()=>{
    for(const m of [0,.5,1]) expect(effectiveMeasure('spear',m,'spearSweep').width)
      .toBeGreaterThan(effectiveMeasure('spear',m,'spearLineThrust').width);
  });
  it('uses the target surface rather than the centre and rejects cramped reach',()=>{
    const target={id:'boss',pos:{x:5,y:5},radius:1.1};
    const p=effectiveMeasure('spear',1);
    expect(surfaceDistance({x:8.1,y:5},target)).toBeCloseTo(2);
    expect(distanceState(1,p)).toBe('tooClose');
    expect(distanceState(2,p)).toBe('direct');
    expect(distanceState(4,p)).toBe('ready');
  });
  it('detects a body crossed even when both movement endpoints are clear',()=>{
    const r=travel('a',{x:2,y:5},{x:8,y:5});
    expect(conflicts([r],[{id:'b',pos:{x:5,y:5},radius:.3}],[],field)).toContainEqual({kind:'body',withId:'b',phase:'entry'});
  });
  it('rejects crossing simultaneous paths, permits sequential use',()=>{
    const a=travel('a',{x:2,y:5},{x:8,y:5});
    const b=travel('b',{x:5,y:2},{x:5,y:8});
    expect(capsulesOverlap(a.shape,b.shape)).toBe(true);
    expect(conflicts([b],[],[a],field)).toHaveLength(1);
    expect(conflicts([travel('b',b.shape.a,b.shape.b,500,1000)],[],[a],field)).toHaveLength(0);
  });
  it('allows intended target weapon contact, never body penetration',()=>{
    const rs=poseReservations({owner:'a',action:'one',phase:'contact',pos:{x:5,y:5},heading:0,bodyRadius:.3,forward:1.5,measure:effectiveMeasure('oneHandedSword',1),startMs:0,endMs:100,targetId:'e'});
    expect(conflicts(rs,[{id:'e',pos:{x:6.5,y:5},radius:.5}],[],field)).toHaveLength(0);
    expect(conflicts(rs,[{id:'e',pos:{x:5.2,y:5},radius:.5}],[],field)).not.toHaveLength(0);
    expect(conflicts(rs,[{id:'friend',pos:{x:6,y:5},radius:.3}],[],field)).not.toHaveLength(0);
  });
  it('checks boundaries and releases cancelled/expired claims',()=>{
    const a=travel('a',{x:.1,y:1},{x:2,y:1});
    expect(conflicts([a],[],[],field)[0]?.kind).toBe('boundary');
    expect(expireReservations([a],500)).toEqual([]);
    expect(releaseAction([a],'a','skill')).toEqual([]);
    expect(releaseAction([a],'b','skill')).toEqual([a]);
  });
  it('finds in-field ready positions outside direct reach',()=>{
    const t={id:'e',pos:{x:10,y:10},radius:1.1};
    const p=effectiveMeasure('oneHandedSword',.5);
    const spots=readyCandidates(t,p,0,field,.3);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every(s=>surfaceDistance(s,t)>=p.ready.min-1e-8&&surfaceDistance(s,t)<=p.ready.max+1e-8)).toBe(true);
  });
});
