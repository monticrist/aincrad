import { describe, expect, it } from 'vitest';
import { COMPANY_TOWNS, MEETING, MEETING_QUIET, NPC_ADVENTURERS, companyOf, getQuest, meetingActs, meetingClose, type MeetingTruth } from '../src/index.ts';
import { SOURCE_PEOPLE } from '../src/canon.ts';

const quest = getQuest(MEETING.quest)!, step = quest.steps.at(-1)!;
const truth: MeetingTruth = { name: '하늘', opened: false, tries: 0, known: 0, brought: null, six: null, people: 6 };
const text = (t: Partial<MeetingTruth>) => JSON.stringify(meetingActs({ ...truth, ...t }));

describe('the meeting before the first boss (A72)', () => {
  it('is the last step of the floor’s main quest: every answer has an ending of its own, none gives an advantage, and none has to be given', () => {
    expect(step).toMatchObject({ id: MEETING.step, scene: 'meeting' });
    expect(step.branches).toBeUndefined();
    expect(step.answers!.map((a) => a.next)).toEqual(quest.endings!.map((e) => `end:${e.id}`));
    for (const e of quest.endings!) {
      expect(e.reward).toEqual({});
      expect(e.trace.town).toBe(MEETING.town);
    }
  });

  it('is held by people of the town who are not for hire, so that they are there for everybody who comes', () => {
    expect(COMPANY_TOWNS).toContain(MEETING.town);
    for (const name of [MEETING.speaker, MEETING.bold, MEETING.wary]) {
      expect(companyOf(MEETING.town).some((n) => n.nameKo === name), name).toBe(true);
      expect(NPC_ADVENTURERS.some((n) => n.nameKo === name), name).toBe(false);
    }
  });

  it('says what is so: who has tried, what is known, what one brought, what became of the six, and how many have come', () => {
    expect(text({})).toContain('들어간 공략대는 아직 없습니다');
    expect(text({ tries: 3 })).toContain('3번 들어갔습니다');
    expect(text({})).toContain('아직 한 줄도 없다');
    expect(text({ known: 2 })).not.toContain('아직 한 줄도 없다');
    for (const b of getQuest(MEETING.quest)!.steps.find((s) => s.branches)!.branches!) expect(text({ brought: b.id }), b.id).toContain('하늘이');
    expect(text({})).not.toContain('하늘');
    // that one of them lives is told only to those who have found it out
    expect(text({})).toContain('아직 돌아오지 않았습니다');
    expect(text({ six: 'six' })).toContain('오늘 이 계단에 앉아 있습니다');
    for (const e of getQuest('f1-witness')!.endings!) expect(text({ six: e.id }), e.id).not.toContain('아직 돌아오지 않았습니다');
    expect(new Set([1, 12, 28, 48].map((people) => meetingActs({ ...truth, people })[0]!.sceneKo)).size).toBe(3);
  });

  it('asks nothing once the door is open', () => {
    expect(meetingActs({ ...truth, opened: true }).map((a) => a.id)).toEqual(['opened']);
    expect(meetingActs(truth).map((a) => a.id)).toEqual(['door', 'known', 'apart']);
    expect(meetingClose(true, 8, 48)).not.toContain('공략대');
  });

  it('names nobody out of the source works, and tells nothing of how the boss fights', () => {
    const all = [text({}), text({ known: 3, tries: 2, six: 'six', brought: 'scout' }), text({ opened: true }), MEETING_QUIET, meetingClose(false, 8, 48), JSON.stringify([step, quest.endings])].join(' ');
    for (const name of SOURCE_PEOPLE) expect(all).not.toContain(name);
    for (const word of ['일루팡', '코볼트', '등 뒤 벽', '근위병']) expect(all).not.toContain(word);
  });
});
