import { describe, expect, it } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, MODEL_SCALE } from '../../lib/handheld/layout';
import { DEVICE, DEVICE_HALF_WIDTH, DEVICE_TOP, onDevice } from './objects/device';
import { BUSHES, MOSS, SHELVES, TOADSTOOLS, VINES } from './objects/growth';
import { COLUMNS, LAST_STAGE, PlantToy, ROWS } from './objects/plantToy';
import { groundHeight, islandEdge, onIsland } from './objects/terrain';
import { LAYOUT } from './placement';

describe('섬', () => {
  it('가운데가 가장자리보다 솟아 있다', () => {
    for (let a = 0; a < 6.28; a += 0.3) {
      const edge = islandEdge(a);
      expect(groundHeight(Math.cos(a) * edge, Math.sin(a) * edge)).toBeLessThan(groundHeight(0, 0));
    }
  });

  it('놓인 오브제는 모두 섬 위에 있다', () => {
    for (const object of LAYOUT.objects) {
      const [x, y] = object.spot;
      expect(onIsland(x, -y), object.id).toBe(true);
    }
  });
});

describe('게임기에 붙은 것', () => {
  /** 앞면의 점이 그림 좌표(왼쪽 위 원점, 너비 100)에서 어디인지 */
  const onFace = ([x, y]: readonly number[]) => [(x + DEVICE_HALF_WIDTH) / MODEL_SCALE, BODY.height - (y + DEVICE.buried) / MODEL_SCALE];

  it('겉면 좌표는 땅에서 0, 꼭대기에서 1이다', () => {
    expect(onDevice('left', 0.5, 0).position[1]).toBe(0);
    expect(onDevice('left', 0.5, 1).position[1]).toBeCloseTo(DEVICE_TOP);
    expect(onDevice('top', 0.5, 0.5).position[1]).toBeCloseTo(DEVICE_TOP);
  });

  it('앞면의 덩굴은 화면 테두리와 버튼을 가리지 않는다', () => {
    for (const vine of VINES) {
      for (const p of vine.path.filter(({ normal }) => normal[2] === 1)) {
        const [x, y] = onFace(p.position);
        const inBezel = x > BEZEL.x && x < BEZEL.x + BEZEL.width && y > BEZEL.y && y < BEZEL.y + BEZEL.height;
        expect(inBezel, `${x}, ${y}`).toBe(false);
        for (const button of [DPAD, FACE_BUTTONS.a, FACE_BUTTONS.b]) expect(Math.hypot(x - button.x, y - button.y)).toBeGreaterThan(8);
      }
    }
  });

  it('덤불과 빨간 버섯은 윗면 오른쪽, 선반버섯은 오른쪽 옆면에 모인다', () => {
    for (const { at } of [...BUSHES, ...TOADSTOOLS]) {
      expect(at.normal).toEqual([0, 1, 0]);
      expect(at.position[0]).toBeGreaterThan(0);
    }
    for (const { at } of SHELVES) expect(at.normal).toEqual([1, 0, 0]);
  });

  it('이끼 띠는 겉면 안에 있다', () => {
    for (const { from, to } of MOSS) for (const v of [...from, ...to]) expect(v >= 0 && v <= 1).toBe(true);
  });
});

describe('화분 놀이', () => {
  it('A로 꽃까지 자라고 B로 씨앗까지 줄어든다', () => {
    const toy = new PlantToy();
    for (let i = 0; i < 9; i++) toy.press('a');
    expect(toy.stage).toBe(LAST_STAGE);
    expect(toy.press('a')).toBe(false);
    for (let i = 0; i < 9; i++) toy.press('b');
    expect(toy.stage).toBe(0);
  });

  it('START는 씨앗으로 되돌리고, 그림은 늘 액정 칸에 맞는다', () => {
    const toy = new PlantToy();
    for (const button of ['left', 'left', 'left', 'a', 'a', 'select'] as const) toy.press(button);
    expect(toy.lean).toBe(-2);
    const cells = toy.cells();
    expect(cells).toHaveLength(COLUMNS * ROWS);
    expect(cells.every((tone) => tone >= 0 && tone <= 3)).toBe(true);
    toy.press('start');
    expect([toy.stage, toy.lean]).toEqual([0, 0]);
  });
});

/** 배열 지문: 길이, 합, 제곱합, 자리 무게 합 (차례가 바뀌어도 달라진다) */
function fingerprint(a: ArrayLike<number>): [number, number, number, number] {
  let sum = 0;
  let squares = 0;
  let weighted = 0;
  for (let k = 0; k < a.length; k++) {
    sum += a[k];
    squares += a[k] * a[k];
    weighted += a[k] * ((k % 11) + 1);
  }
  return [a.length, sum, squares, weighted];
}

const expectPrint = (a: ArrayLike<number>, expected: readonly number[], label: string, digits = 4) => {
  const print = fingerprint(a);
  expect(print[0], `${label} 길이`).toBe(expected[0]);
  for (let k = 1; k < 4; k++) expect(print[k], `${label} ${k}`).toBeCloseTo(expected[k], digits);
};

const close = (ours: ArrayLike<number>, theirs: readonly number[], label: string, digits = 5) => {
  expect(ours.length, label).toBe(theirs.length);
  for (let k = 0; k < ours.length; k++) expect(ours[k], `${label} ${k}`).toBeCloseTo(theirs[k], digits);
};

describe('모양·잎·붙어 자란 것 (three 길 기록값)', () => {
  // 기댓값은 WebGPU 포팅 단계 8c(docs/plans/webgpuPort/finishPort.md)에서 three 길을 지우기 전에 그 구현(graphics/shapes.ts)이 같은 입력으로 지은 값을 적어 둔 것이다.
  // 그때 이 모양들은 three 길과 꼭짓점·법선·색인이 똑같았다. 지문은 [길이, 합, 제곱합, 자리 무게 합] (`fingerprint`).
  it('섬·돌·통나무·버섯·잎·풀 모양이 three 길이 지은 꼭짓점·색인·바람 거리와 같다', async () => {
    const ours = await import('./graphics/gpu/shapes');
    const rock = { seed: 7, size: [0.6, 0.4, 0.5] as [number, number, number] };
    const log = { length: 1.2, radius: 0.12 };
    // [이름, 도형, 자리 지문, 법선 지문, 색인 지문]
    const recorded: [string, import('../../lib/geometry').Geometry, number[], number[], number[]][] = [
      ['rock', ours.rockShape(rock), [6756, 294.650681, 153.035461, 1776.914744], [6756, 177.09843, 2252.000003, 1083.893304], [13500, 15200461, 22820172743, 91176025]],
      ['bark', ours.logShape(log).bark, [11931, 4.782948, 558.506817, 27.354609], [11931, 52.505762, 3976.999999, 302.892196], [23040, 45803520, 120015302400, 274793289]],
      ['wood', ours.logShape(log).wood, [1746, -0.24049, 214.762616, -4.197284], [1746, -1.596702, 582, -5.808478], [1728, 501984, 194510688, 3014143]],
      ['island top', ours.islandShape().top, [23043, 288.294105, 4162.389657, 1727.354338], [23043, 7434.188948, 7681.000005, 44603.369765], [46080, 173322000, 878417146800, 1039969912]],
      ['island soil', ours.islandShape().soil, [2874, -223.54987, 1092.59277, -1344.183512], [2874, -589.707815, 958, -3540.364198], [4800, 2263017, 1377379209, 13575588]],
      ['toadstool cap', ours.toadstoolShape(0.1, 0.2).cap, [2109, 169.69773, 44.75519, 1017.139414], [2109, 436.403851, 703.000002, 2613.95234], [3888, 1364688, 630918072, 8184546]],
      ['shelf rim', ours.shelfShape(0.15).rim, [651, 12.245714, 3.20991, 73.947005], [651, -13.102224, 217, -91.854786], [1080, 116640, 16577100, 700035]],
      ['leaf', ours.leafShape(0.62, 0.3, 0.22, 0.014), [54, 10.065983, 7.404762, 60.59347], [54, 18.1202, 18, 113.086963], [120, 1020, 11100, 6126]],
      ['tuft', ours.tuftShape(0.024), [120, 16.218654, 14.38857, 97.504066], [120, 35.408663, 40, 213.805901], [180, 3510, 92130, 20964]],
    ];
    for (const [label, geometry, position, normal, index] of recorded) {
      expectPrint(geometry.attribute('position').array, position, label);
      expectPrint(geometry.attribute('normal').array, normal, `${label} normal`, 3);
      expect(geometry.index, `${label} index`).not.toBeNull();
      expect(fingerprint(Array.from(geometry.index!)), `${label} index`).toEqual(index);
    }
    const sway = ours.tuftShape(0.024).attribute('uv1');
    const values: number[] = [];
    for (let i = 0; i < sway.count; i++) values.push(sway.get(i, 0));
    expectPrint(values, [40, 0.373333334, 0.006968889, 2.205333337], 'sway', 6);
  });

  // 기댓값은 단계 8c에서 three 길(graphics/foliage.ts·graphics/growth.ts)을 지우기 전에 그 구현이 같은 입력으로 지은 값을 적어 둔 것이다.
  it('잎 인스턴스와 붙어 자란 것이 three 길이 지은 행렬·색과 같다', async () => {
    const { leafInstanceSet, createGrowthScene } = await import('./graphics/gpu/growth');
    const { Vector3: V } = await import('../../lib/math/vector');
    const { Material, Mesh, InstanceSet } = await import('../../lib/scene');
    const { leafShape } = await import('./graphics/gpu/shapes');
    const leaves = [
      { p: [0.1, 0.2, 0.3], up: [0.2, 1, 0.1], spin: 1.3, scale: [0.04, 0.03, 0.05], tint: 0.3 },
      { p: [-0.4, 0.1, 0.2], up: [0, 0.6, 0.8], forward: [0.6, 0.2, -0.7], scale: [0.1, 0.1, 0.1], tint: 0.95 },
    ] as const;
    const norm = (v: readonly number[]) => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return new V(v[0] / l, v[1] / l, v[2] / l);
    };
    const ours = leafInstanceSet(leafShape(0.62, 0.3, 0.22, 0.014), new Material('pbr'), leaves.map((l) => ({ position: new V(...l.p), up: norm(l.up), forward: 'forward' in l ? norm(l.forward) : undefined, spin: 'spin' in l ? l.spin : undefined, scale: l.scale, tint: l.tint })), [0x2f7a3d, 0x7cc44c]);
    const theirs = [
      { matrix: [0.010865, 0.001673, -0.03846, 0, 0.005855, 0.029277, 0.002928, 0, 0.04712, -0.010709, 0.012846, 0, 0.1, 0.2, 0.3, 1], color: [0.080365, 0.301836, 0.054347] },
      { matrix: [-0.069502, 0.057519, -0.043139, 0, 0.033534, 0.079007, 0.051316, 0, 0.0636, 0.0212, -0.0742, 0, -0.4, 0.1, 0.2, 1], color: [0.1929, 0.534142, 0.070992] },
    ];
    const stride = ours.stride;
    theirs.forEach(({ matrix, color }, i) => {
      close(ours.data.subarray(i * stride, i * stride + 16), matrix, `matrix ${i}`);
      close(ours.data.subarray(i * stride + 16, i * stride + 19), color, `color ${i}`);
    });

    // 붙어 자란 것: 같은 차례의 메시(M)·잎 인스턴스(L), 잎 수, 잎 첫·끝 행렬과 메시 꼭짓점·월드 행렬을 이어 붙인 지문
    const g = () => new Material('pbr');
    const ourKit = { bark: g(), red: g(), cream: g(), orange: g(), pale: g(), mesh: (geo: never, mat: never) => new Mesh(geo, mat), leaves: (_shape: 'leaf' | 'moss', l: never[], palette: readonly number[]) => leafInstanceSet(leafShape(0.62, 0.3, 0.22, 0.014), g(), l, palette) };
    let kinds = '';
    const counts: number[] = [];
    const leafMatrices: number[] = [];
    const positions: number[] = [];
    const worlds: number[] = [];
    for (const n of createGrowthScene(ourKit as never)) {
      n.updateWorld(true);
      n.traverse((o) => {
        if (o instanceof InstanceSet) {
          kinds += 'L';
          counts.push(o.count);
          for (const k of [0, o.count - 1]) leafMatrices.push(...o.data.subarray(k * o.stride, k * o.stride + 16));
        } else if (o instanceof Mesh) {
          kinds += 'M';
          positions.push(...o.geometry.attribute('position').array);
          worlds.push(...o.world);
        }
      });
    }
    expect(kinds).toBe('MMMMMLLLMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM');
    expect(counts).toEqual([82, 780, 1325]);
    expectPrint(leafMatrices, [96, 11.06536, 15.257512, 63.237559], 'leaf matrices');
    expectPrint(positions, [30534, 2494.06094, 6776.406726, 14949.521171], 'mesh positions');
    expectPrint(worlds, [688, 163.131447, 194.02088, 1018.11956], 'mesh world', 5);
  });
});
