import { describe, expect, it } from 'vitest';
import { ko, subject, withParticle } from '../src/index.ts';

describe('particles after names', () => {
  it('follows the last syllable of the name, and leaves both forms where that cannot be told', () => {
    const and = (name: string) => withParticle(name, '과', '와');
    expect(['그린 웜', '바위뿔 산양', '프렌지 보어', '리틀 네펜데스', 'Kael'].map(and))
      .toEqual(['그린 웜과', '바위뿔 산양과', '프렌지 보어와', '리틀 네펜데스와', 'Kael과(와)']);
    expect(['바렌', '세라', '나', '하나', 'Kael'].map(subject)).toEqual(['바렌이', '세라가', '내가', '하나가', 'Kael이(가)']);
  });

  it('reads right in the texts that take names', () => {
    const S = ko.hunting.stage;
    expect(S.encounter('그린 웜', false)).toBe('그린 웜과 교전');
    expect(S.encounter('프렌지 보어', false)).toBe('프렌지 보어와 교전');
    expect(S.encounter('그린 웜', true)).toBe('그린 웜에게 기습당함');
    expect(S.coverLog('바렌', '나')).toBe('내가 바렌 대신 공격을 받으러 들어감');
    expect(S.readLog('나', '버티컬', 2)).toBe('몬스터가 나의 「버티컬」을 읽음 (2단계)');
    expect(ko.hunting.attackStats.risky('슬랜트', 4)).toBe('「슬랜트」는 10번 중 4번 끊기거나 반격당했습니다.');
  });
});
