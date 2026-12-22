import { describe, expect, it } from 'vitest';
import { clickRecipe, robotSeconds } from './clickSounds';
import { robotBlink } from './handheld/look/robot';
import { soundDefaults } from './soundTuning';

const PAGES = { key: 'soundKey', mouse: 'soundMouse', button: 'soundButton', monitor: 'soundMonitor' } as const;
const recipe = (kind: keyof typeof PAGES, down: boolean) => clickRecipe(kind, down, soundDefaults(PAGES[kind]));
const ROBOT = soundDefaults('soundRobot');
const SECONDS = robotSeconds(ROBOT);

describe('책상 키보드·마우스·게임기 효과음 (clickSounds.ts)', () => {
  it('뗄 때는 누를 때보다 작고 짧다', () => {
    for (const kind of ['key', 'mouse', 'button', 'monitor'] as const) {
      const down = recipe(kind, true);
      const up = recipe(kind, false);
      expect(up.noise.gain).toBeLessThan(down.noise.gain);
      expect(up.body.gain).toBeLessThan(down.body.gain);
      expect(up.noise.seconds).toBeLessThan(down.noise.seconds);
    }
  });

  it('전체 크기는 딸깍과 울림에 함께 곱한다', () => {
    const values = soundDefaults('soundKey');
    const loud = clickRecipe('key', true, { ...values, volume: 2 });
    expect(loud.noise.gain).toBeCloseTo(values.downNoiseGain * 2);
    expect(loud.body.gain).toBeCloseTo(values.downBodyGain * 2);
  });

  it('마우스는 키보드보다 높고 짧다', () => {
    const key = recipe('key', true);
    const mouse = recipe('mouse', true);
    expect(mouse.noise.frequency).toBeGreaterThan(key.noise.frequency);
    expect(mouse.noise.seconds).toBeLessThan(key.noise.seconds);
  });

  it('로봇 소리는 음높이가 0 위에서 여러 번 오르내린다', () => {
    expect(ROBOT.depth).toBeLessThan(ROBOT.frequency);
    expect(ROBOT.cycles).toBeGreaterThanOrEqual(2);
    expect(SECONDS).toBeGreaterThan(ROBOT.attack + ROBOT.release);
  });

  it('로봇 눈은 소리가 나는 동안 오르내림마다 한 번 꺼지고, 앞뒤로는 켜져 있다', () => {
    const steps = 1000;
    let offs = 0;
    for (let i = 1; i < steps; i++) {
      const at = (n: number) => robotBlink((n / steps) * SECONDS, ROBOT);
      if (at(i - 1) === 1 && at(i) === 0) offs++;
    }
    expect(offs).toBe(ROBOT.cycles);
    expect(robotBlink(-1, ROBOT)).toBe(1);
    expect(robotBlink(SECONDS, ROBOT)).toBe(1);
  });
});
