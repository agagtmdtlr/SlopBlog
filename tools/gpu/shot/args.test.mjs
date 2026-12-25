import { describe, expect, it } from 'vitest';
import { parseShotArgs, summarize } from './args.mjs';

describe('사진 도구 옵션', () => {
  it('비우면 메인 방을 기본 크기로 .shots/에 찍는다', () => {
    expect(parseShotArgs([])).toMatchObject({ content: 'home', width: 1024, height: 768, ratio: 1, touch: false, file: '.shots/home.png', tuning: {} });
  });

  it('콘텐츠, 카메라, 튜닝 값, 창 모양을 읽는다', () => {
    const shot = parseShotArgs(['planet', '--phone-wide', '--camera', '1,-2,3.5', '--look', '0,0,0', '--fov', '30', '--set', 'titleCard.opacity=0', '--set', 'toneMapping.mapping=aces', '--query', '?batch=off', '--play']);
    expect(shot).toMatchObject({ content: 'planet', width: 844, height: 390, ratio: 2, touch: true, camera: [1, -2, 3.5], look: [0, 0, 0], fov: 30, query: 'batch=off', play: true, file: '.shots/planet.png' });
    expect(shot.tuning).toEqual({ 'titleCard.opacity': 0, 'toneMapping.mapping': 'aces' });
  });

  it.each([
    [['--wat'], /모르는 옵션/],
    [['--out'], /값이 없습니다/],
    [['--size', '10'], /수 2개/],
    [['--size', '4x4'], /16 이상/],
    [['--camera', '1,2,셋'], /수 3개/],
    [['--date', '어제'], /시각/],
    [['--set', 'opacity=0'], /페이지\.이름=값/],
    [['home', 'planet'], /하나만/],
  ])('%j는 까닭을 알리며 멈춘다', (args, message) => {
    expect(() => parseShotArgs(args)).toThrow(message);
  });

  it('결과 글: 다시 쓸 수 있는 카메라, 빠진 리소스, 오류를 적고 막힌 저장소 경고는 한 줄로 모은다', () => {
    const result = { width: 8, height: 6, draws: 3, objects: ['robot'], camera: { position: [1, 2, 3.456], target: [0, 0, 0], fovY: Math.PI / 6 }, problems: ['그림 막힘', 'WGSL 오류'] };
    const assets = { local: new Set(), standIns: new Set(['handheld/crt-monitor']), missing: new Set(['preview/holo']), blocked: '막힘' };
    const text = summarize({ out: '/tmp/a.png', result, assets, seconds: 3, list: true });
    expect(text).toContain('--camera 1,2,3.46 --look 0,0,0 --fov 30.0');
    expect(parseShotArgs(text.split('\n')[1].replace('카메라: ', '').split(' '))).toMatchObject({ camera: [1, 2, 3.46], fov: 30 });
    expect(text).toContain('다시 만든 리소스: handheld/crt-monitor');
    expect(text).toContain('그림에서 빠진 리소스: preview/holo (막힘)');
    expect(text).toContain('  WGSL 오류');
    expect(text).not.toContain('그림 막힘');
    expect(text).toContain('오브젝트: robot');
  });
});
