import { describe, expect, it } from 'vitest';
import { pickQuality } from './quality';

const pc = { search: '', coarsePointer: false, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome' };
describe('pickQuality', () => {
  it('PC는 high', () => expect(pickQuality(pc)).toBe('high'));
  it('터치 기기는 low', () => expect(pickQuality({ ...pc, coarsePointer: true })).toBe('low'));
  it('모바일 UA는 low', () => expect(pickQuality({ ...pc, userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' })).toBe('low'));
  it('주소가 이긴다', () => {
    expect(pickQuality({ ...pc, search: '?quality=low' })).toBe('low');
    expect(pickQuality({ ...pc, coarsePointer: true, search: '?quality=high' })).toBe('high');
  });
});
