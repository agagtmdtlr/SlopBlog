import { describe, expect, it } from 'vitest';
import { mat4LookAt, mat4Multiply, mat4Perspective, mat4TransformPoint } from '../../lib/math/math';
import { fitKeyboardCamera, keyboardCamera } from '.';
import { BALL_COUNT, ballColor, BallField, FADE_SECONDS, flightPosition, FLIGHT_SECONDS, launchVelocity } from './balls';
import { KEY_CODES, KEY_COUNT, isBlack, keyAtRay, keyLayout, keyboardWidth, noteFrequency, STEP } from './keys';
import { PianoState } from './piano';
import { KEYBOARD_TUNING, TUNED } from './tuning';

const keys = keyLayout();
const DOWN: readonly [number, number, number] = [0, -1, 0];

describe('전자 키보드', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(KEYBOARD_TUNING.problems).toEqual([]);
  });

  it('두 옥타브와 위 도: 흰 건반 15, 검은 건반 10', () => {
    expect(keys).toHaveLength(KEY_COUNT);
    expect(keyboardWidth(keys)).toBe(15);
    expect(keys.filter((k) => k.black)).toHaveLength(10);
    expect(keys[0].black).toBe(false);
    expect(keys.at(-1)?.black).toBe(false);
    expect([61, 63, 66, 68, 70].every(isBlack)).toBe(true);
  });

  it('평균율: A4는 440Hz, 한 옥타브 위는 두 배', () => {
    expect(noteFrequency(69)).toBeCloseTo(440, 9);
    expect(noteFrequency(72) / noteFrequency(60)).toBeCloseTo(2, 9);
  });

  it('위에서 누르면 그 자리의 건반이 잡힌다 (검은 건반이 흰 건반보다 먼저)', () => {
    for (const key of keys) {
      const [x, , z] = key.center;
      expect(keyAtRay(keys, [x, 10, z], DOWN), `${key.note}`).toBe(key.index);
    }
    // 흰 건반 앞쪽(검은 건반이 없는 곳)은 흰 건반이다
    const c = keys[0];
    expect(keyAtRay(keys, [c.center[0] + 0.45, 10, 2.5], DOWN)).toBe(0);
    // 건반 밖은 없다
    expect(keyAtRay(keys, [20, 10, 0], DOWN)).toBeNull();
  });

  it('화면에서 건반 윗면을 누르면 그 건반이 잡힌다 (가로·세로 화면)', () => {
    for (const aspect of [16 / 9, 9 / 19.5]) {
      const camera = keyboardCamera();
      fitKeyboardCamera(camera, keys, aspect);
      const view = camera.view(TUNED.environment.fovDegrees, 0.5, 120);
      const project = mat4Multiply(mat4Perspective(view.fovY, aspect, view.near, view.far), mat4LookAt(view.position, view.target, view.up));
      for (const key of keys) {
        // 윗면 앞쪽 (검은 건반이 없는 흰 건반 앞, 검은 건반은 윗면 가운데)
        const z = key.black ? key.center[2] : 2.2;
        const top: [number, number, number] = [key.center[0], key.center[1] + key.size[1] / 2, z];
        const [x, y] = mat4TransformPoint(project, top);
        expect(Math.abs(x), `${aspect} ${key.note}`).toBeLessThan(1);
        expect(keyAtRay(keys, camera.position, camera.ray(x, y, TUNED.environment.fovDegrees, aspect)), `${aspect} ${key.note}`).toBe(key.index);
      }
    }
  });

  it('흰 건반끼리, 검은 건반끼리 겹치지 않는다', () => {
    for (const black of [false, true]) {
      const row = keys.filter((k) => k.black === black).map((k) => k.center[0]);
      for (let i = 1; i < row.length; i++) expect(row[i] - row[i - 1]).toBeGreaterThan(black ? 0.56 : 0.94);
    }
  });

  it('컴퓨터 키는 모두 건반 안을 가리키고 모든 건반에 닿는다', () => {
    const targets = new Set(Object.values(KEY_CODES));
    for (const k of targets) expect(k).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < KEY_COUNT; i++) expect(targets.has(i), `${i}`).toBe(true);
  });

  it('여러 손이 같은 건반을 누르면 소리는 한 번, 마지막 손이 뗄 때 멈춘다', () => {
    const piano = new PianoState(KEY_COUNT);
    piano.set('a', 3);
    piano.set('b', 3);
    expect(piano.takeChanges()).toEqual([{ key: 3, down: true }]);
    piano.set('a', null);
    expect(piano.takeChanges()).toEqual([]);
    piano.set('b', null);
    expect(piano.takeChanges()).toEqual([{ key: 3, down: false }]);
  });

  it('끌어서 미끄러지면 앞 건반을 떼고 새 건반을 누른다', () => {
    const piano = new PianoState(KEY_COUNT);
    piano.set('pointer:1', 0);
    piano.set('pointer:1', 2);
    expect(piano.takeChanges()).toEqual([{ key: 0, down: true }, { key: 0, down: false }, { key: 2, down: true }]);
    piano.releaseExcept('pointer:', new Set());
    expect(piano.takeChanges()).toEqual([{ key: 2, down: false }]);
  });

  it('누르기만 해서는 건반이 내려가지 않고, 공에 맞으면 잠깐 내려갔다 올라온다', () => {
    const piano = new PianoState(KEY_COUNT);
    piano.set('a', 5);
    for (let i = 0; i < 12; i++) piano.step(1 / 120);
    expect(piano.depth[5]).toBe(0);
    piano.strike(5);
    for (let i = 0; i < 12; i++) piano.step(1 / 120);
    expect(piano.depth[5]).toBeGreaterThan(0.95);
    expect(piano.depth[4]).toBe(0);
    for (let i = 0; i < 60; i++) piano.step(1 / 120);
    expect(piano.depth[5]).toBeLessThan(0.02);
  });

  it('계단: 흰 건반은 오른쪽으로 한 칸씩 높아지고, 검은 건반은 양옆보다 솟는다', () => {
    const whites = keys.filter((k) => !k.black);
    for (let i = 1; i < whites.length; i++) expect(whites[i].hit[1] - whites[i - 1].hit[1]).toBeCloseTo(STEP, 9);
    for (const key of keys.filter((k) => k.black)) {
      const neighbors = whites.filter((w) => Math.abs(w.center[0] - key.center[0]) < 1);
      expect(neighbors).toHaveLength(2);
      for (const w of neighbors) expect(key.hit[1]).toBeGreaterThan(w.hit[1]);
    }
  });

  it('던진 공은 정해진 시간 뒤 맞힐 자리에 닿고, 그때 한 번만 맞았다고 알린다', () => {
    const field = new BallField();
    const from: [number, number, number] = [-15, 4, 4];
    const to: [number, number, number] = [-3, 1, 1.6];
    expect(flightPosition(from, launchVelocity(from, to), FLIGHT_SECONDS).every((v, i) => Math.abs(v - to[i]) < 1e-9)).toBe(true);
    field.launch(7, from, to, [1, 1, 1]);
    const hits: number[] = [];
    let steps = 0;
    while (field.activeCount > 0 && steps < 1000) {
      hits.push(...field.step(1 / 120));
      steps++;
    }
    expect(hits).toEqual([7]);
    // 날기 + 사라지기 시간 안에 끝난다
    expect(steps / 120).toBeLessThan(FLIGHT_SECONDS + FADE_SECONDS + 0.02);
  });

  it('공이 모자라면 가장 오래된 공을 다시 쓴다', () => {
    const field = new BallField();
    for (let i = 0; i < BALL_COUNT; i++) field.launch(i % KEY_COUNT, [0, 5, 5], [0, 0, 0], [1, 1, 1]);
    expect(field.activeCount).toBe(BALL_COUNT);
    expect(field.launch(3, [0, 5, 5], [0, 0, 0], [1, 1, 1])).toBe(0);
  });

  it('공 색은 무지개 세기 0이면 바탕색, 음마다 다르다', () => {
    expect(ballColor(4, KEY_COUNT, [0.2, 0.3, 0.4], 0)).toEqual([0.2, 0.3, 0.4]);
    expect(ballColor(0, KEY_COUNT, [1, 1, 1], 1)).not.toEqual(ballColor(24, KEY_COUNT, [1, 1, 1], 1));
  });
});
