import { describe, expect, it } from 'vitest';
import { nextVersionName } from './next.mjs';

describe('다음 배포 버전명 (npm run version:next)', () => {
  it('오늘(서울) main 커밋 수 + 1', () => {
    const now = '2026-12-21T07:00:00Z'; // 서울 16시
    const times = ['2026-12-21T06:49:48Z', '2026-12-21T01:41:50Z', '2026-12-20T14:59:00Z'];
    expect(nextVersionName(now, times)).toBe('2026.12.21-3');
  });

  it('오늘 들어간 것이 없으면 1번', () => {
    expect(nextVersionName('2026-12-21T07:00:00Z', ['2026-12-19T04:43:48Z'])).toBe('2026.12.21-1');
  });

  it('서울 자정을 넘긴 UTC 시각도 서울 날짜로 센다', () => {
    expect(nextVersionName('2026-12-20T16:30:00Z', ['2026-12-20T15:10:00Z', '2026-12-20T14:50:00Z'])).toBe('2026.12.21-2');
  });
});
