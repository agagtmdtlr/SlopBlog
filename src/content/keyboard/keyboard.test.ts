import { describe, expect, it } from 'vitest';
import { mat4LookAt, mat4Multiply, mat4Perspective, mat4TransformPoint } from '../../lib/math/math';
import { fitKeyboardCamera, keyboardCamera } from '.';
import { BALL_COUNT, ballColor, BallField, FADE_SECONDS, flightPosition, FLIGHT_SECONDS, launchVelocity } from './balls';
import { arrangementFor, KEY_CODES, KEY_COUNT, keyAtRay, keyLayout, noteFrequency, NOTES } from './keys';
import { PianoState } from './piano';
import { KEYBOARD_TUNING, TUNED } from './tuning';

const keys = keyLayout();
const DOWN: readonly [number, number, number] = [0, -1, 0];

describe('버섯 숲 건반', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(KEYBOARD_TUNING.problems).toEqual([]);
  });

  it('버섯 10개, 도·레·미·솔·라 두 옥타브 (가로 한 줄과 세로 여러 줄 모두)', () => {
    expect(keys).toHaveLength(10);
    expect(keyLayout('field').map((k) => k.note)).toEqual(NOTES);
    expect(KEY_COUNT).toBe(10);
    expect(keys.map((k) => k.note)).toEqual(NOTES);
    expect(NOTES.map((n) => n % 12)).toEqual([0, 2, 4, 7, 9, 0, 2, 4, 7, 9]);
  });

  it('평균율: A4는 440Hz, 한 옥타브 위는 두 배', () => {
    expect(noteFrequency(69)).toBeCloseTo(440, 9);
    expect(noteFrequency(72) / noteFrequency(60)).toBeCloseTo(2, 9);
  });

  it('위에서 누르면 그 자리의 버섯이 잡힌다', () => {
    for (const layout of [keys, keyLayout('field')]) {
      for (const key of layout) {
        const [x, , z] = key.hit;
        expect(keyAtRay(layout, [x, 10, z], DOWN), `${key.note}`).toBe(key.index);
      }
    }
    // 버섯 밖은 없다
    expect(keyAtRay(keys, [20, 10, 0], DOWN)).toBeNull();
    expect(keyAtRay(keys, [0, 10, 5], DOWN)).toBeNull();
  });

  it('화면에서 갓 꼭대기를 누르면 그 버섯이 잡히고, 버섯이 모두 한 화면에 든다 (가로·세로 화면)', () => {
    for (const aspect of [16 / 9, 9 / 19.5, 3 / 4]) {
      const keys = keyLayout(arrangementFor(aspect));
      const camera = keyboardCamera();
      fitKeyboardCamera(camera, keys, aspect);
      const view = camera.view(TUNED.environment.fovDegrees, 0.5, 120);
      const project = mat4Multiply(mat4Perspective(view.fovY, aspect, view.near, view.far), mat4LookAt(view.position, view.target, view.up));
      for (const key of keys) {
        const [x, y] = mat4TransformPoint(project, [key.hit[0], key.hit[1] - 0.05, key.hit[2]]);
        // 밑동도 갓 끝도 화면 안이다
        for (const p of [key.foot, [key.hit[0] - key.capRadius, key.hit[1], key.hit[2]], [key.hit[0] + key.capRadius, key.hit[1], key.hit[2]]] as const) {
          const [px, py] = mat4TransformPoint(project, p);
          expect(Math.abs(px), `${aspect} ${key.note}`).toBeLessThan(1);
          expect(Math.abs(py), `${aspect} ${key.note}`).toBeLessThan(1);
        }
        expect(keyAtRay(keys, camera.position, camera.ray(x, y, TUNED.environment.fovDegrees, aspect)), `${aspect} ${key.note}`).toBe(key.index);
      }
    }
  });

  it('세로 화면에서는 여러 줄로 놓여 버섯이 화면을 크게 채운다', () => {
    expect(arrangementFor(9 / 19.5)).toBe('field');
    expect(arrangementFor(16 / 9)).toBe('row');
    for (const aspect of [9 / 19.5, 9 / 16]) {
      const field = keyLayout('field');
      const camera = keyboardCamera();
      fitKeyboardCamera(camera, field, aspect);
      const view = camera.view(TUNED.environment.fovDegrees, 0.5, 120);
      const project = mat4Multiply(mat4Perspective(view.fovY, aspect, view.near, view.far), mat4LookAt(view.position, view.target, view.up));
      const xs: number[] = [];
      const ys: number[] = [];
      let capWidth = Infinity;
      for (const k of field) {
        const [x, y] = mat4TransformPoint(project, k.hit);
        const [left] = mat4TransformPoint(project, [k.hit[0] - k.capRadius, k.hit[1], k.hit[2]]);
        const [right] = mat4TransformPoint(project, [k.hit[0] + k.capRadius, k.hit[1], k.hit[2]]);
        xs.push(x);
        ys.push(y);
        capWidth = Math.min(capWidth, (right - left) / 2);
      }
      // 버섯 가운데들이 화면 가로·세로의 반쯤 넘게 퍼지고, 가장 작은(가장 먼) 갓도 화면 폭의 1/7은 넘는다
      expect(Math.max(...xs) - Math.min(...xs), `${aspect}`).toBeGreaterThan(0.9);
      expect(Math.max(...ys) - Math.min(...ys), `${aspect}`).toBeGreaterThan(0.9);
      expect(capWidth, `${aspect}`).toBeGreaterThan(0.14);
      // 읽는 차례(뒤 줄 왼쪽부터)로 음이 높아진다: 뒤 줄일수록 z가 작다
      for (let i = 1; i < field.length; i++) {
        const [a, b] = [field[i - 1].foot, field[i].foot];
        expect(b[2] > a[2] + 0.5 || (Math.abs(b[2] - a[2]) < 0.5 && b[0] > a[0]), `${i}`).toBe(true);
      }
    }
  });

  it('숲속 배치: 차례는 건반 그대로, 키와 앞뒤 자리는 버섯마다 다르고, 열 때마다 같다', () => {
    for (let i = 1; i < keys.length; i++) expect(keys[i].foot[0]).toBeGreaterThan(keys[i - 1].foot[0]);
    const steps = keys.slice(1).map((k, i) => k.hit[1] - keys[i].hit[1]);
    expect(steps.some((d) => d > 0.02)).toBe(true);
    expect(steps.some((d) => d < -0.02)).toBe(true);
    expect(Math.max(...keys.map((k) => k.foot[2])) - Math.min(...keys.map((k) => k.foot[2]))).toBeGreaterThan(0.5);
    expect(keyLayout()).toEqual(keys);
  });

  it('갓끼리 겹치지 않는다 (가로 한 줄과 세로 여러 줄 모두)', () => {
    for (const layout of [keys, keyLayout('field')]) {
      for (let i = 0; i < layout.length; i++) {
        for (let j = i + 1; j < layout.length; j++) {
          const [a, b] = [layout[i].hit, layout[j].hit];
          expect(Math.hypot(b[0] - a[0], b[2] - a[2]), `${i}·${j}`).toBeGreaterThan(layout[i].capRadius + layout[j].capRadius);
        }
      }
    }
  });

  it('컴퓨터 키는 모두 버섯을 가리키고 모든 버섯에 닿는다', () => {
    const targets = new Set(Object.values(KEY_CODES));
    for (const k of targets) expect(k >= 0 && k < KEY_COUNT).toBe(true);
    for (let i = 0; i < KEY_COUNT; i++) expect(targets.has(i), `${i}`).toBe(true);
  });

  it('여러 손이 같은 버섯을 누르면 새로 누른 것은 한 번이다', () => {
    const piano = new PianoState(KEY_COUNT);
    piano.set('a', 3);
    piano.set('b', 3);
    expect(piano.takeChanges()).toEqual([{ key: 3, down: true }]);
    piano.set('a', null);
    expect(piano.takeChanges()).toEqual([]);
    piano.set('b', null);
    expect(piano.takeChanges()).toEqual([{ key: 3, down: false }]);
  });

  it('끌어서 미끄러지면 앞 버섯을 떼고 새 버섯을 누른다', () => {
    const piano = new PianoState(KEY_COUNT);
    piano.set('pointer:1', 0);
    piano.set('pointer:1', 2);
    expect(piano.takeChanges()).toEqual([{ key: 0, down: true }, { key: 0, down: false }, { key: 2, down: true }]);
    piano.releaseExcept('pointer:', new Set());
    expect(piano.takeChanges()).toEqual([{ key: 2, down: false }]);
  });

  it('누르기만 해서는 버섯이 눌리지 않고, 공에 맞으면 잠깐 눌렸다 펴진다', () => {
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
    expect(ballColor(0, KEY_COUNT, [1, 1, 1], 1)).not.toEqual(ballColor(9, KEY_COUNT, [1, 1, 1], 1));
  });
});
