import { describe, expect, it } from 'vitest';
import type { ContentInstance } from './content';
import { ContentLoop } from './loop';
import { FixedStepper } from './physics/fixedStepper';
import { PlaySession } from './session';

/** 옮기기 전 `App.frame`의 진행 (2026-12-10, 커밋 `bad8369`): 0.1초로 자르고, 플레이 중이면 120Hz로 걷는다 */
function oldFrames(frames: readonly number[], playing: (i: number) => boolean): { steps: number[]; alphas: number[] } {
  const stepper = new FixedStepper(1 / 120, 0.1);
  let alpha = 1;
  const steps: number[] = [];
  const alphas: number[] = [];
  frames.forEach((elapsed, i) => {
    const frameSeconds = Math.min(elapsed, 0.1);
    let count = 0;
    if (playing(i)) alpha = stepper.advance(frameSeconds, () => count++);
    steps.push(count);
    alphas.push(alpha);
  });
  return { steps, alphas };
}

/** 부른 차례를 적는 콘텐츠 */
function recorder(log: string[]): ContentInstance & { steps: number } {
  return {
    steps: 0,
    beforeStep(seconds) {
      log.push(`before:${seconds}`);
    },
    fixedStep() {
      this.steps++;
      log.push('step');
    },
    update(seconds, alpha) {
      log.push(`update:${seconds}:${alpha.toFixed(3)}`);
    },
    render() {
      throw new Error('고리는 그리지 않는다');
    },
    dispose() {},
  };
}

describe('프레임 진행', () => {
  // 고르지 않은 프레임 간격: 60Hz, 144Hz, 끊김, 탭 복귀(긴 간격), 0
  const frames = [1 / 60, 1 / 144, 0.033, 0.25, 1 / 60, 0, 0.0071, 3, 1 / 30, 1 / 90, 0.0166];
  const playing = (i: number) => i < 4 || i > 6;

  it('같은 프레임 간격에 옮기기 전과 같은 고정 걸음 수와 보간 비율이 나온다', () => {
    const before = oldFrames(frames, playing);
    const session = new PlaySession();
    const loop = new ContentLoop(session, new FixedStepper());
    const content = recorder([]);
    loop.content = content;
    session.start();
    const steps: number[] = [];
    const alphas: number[] = [];
    frames.forEach((elapsed, i) => {
      if (playing(i)) session.resume();
      else session.pause();
      const start = content.steps;
      loop.advance(elapsed);
      steps.push(content.steps - start);
      alphas.push(loop.alpha);
    });
    expect(steps).toEqual(before.steps);
    alphas.forEach((alpha, i) => expect(alpha).toBeCloseTo(before.alphas[i], 12));
  });

  it('플레이 중이면 조작 읽기 → 고정 걸음 → 갱신 차례로 부르고, 멈춘 동안은 갱신만 부른다', () => {
    const session = new PlaySession();
    const loop = new ContentLoop(session, new FixedStepper(0.01));
    const log: string[] = [];
    loop.content = recorder(log);
    loop.advance(0.02);
    expect(log).toEqual(['update:0.02:1.000']);
    log.length = 0;
    session.start();
    expect(loop.advance(0.025)).toBe(0.025);
    expect(log).toEqual(['before:0.025', 'step', 'step', 'update:0.025:0.500']);
    log.length = 0;
    session.pause();
    loop.advance(0.5);
    expect(log).toEqual(['update:0.1:0.500']);
  });

  it('콘텐츠가 고른 간격으로 걷는다', () => {
    const session = new PlaySession();
    const stepper = new FixedStepper();
    const loop = new ContentLoop(session, stepper);
    const content = recorder([]);
    loop.content = content;
    session.start();
    stepper.setStep(1 / 30);
    loop.advance(0.11);
    expect(content.steps).toBe(3);
  });
});
