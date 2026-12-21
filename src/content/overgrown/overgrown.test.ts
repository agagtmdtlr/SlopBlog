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

describe('두 그리기 길 (three 없는 모양·잎·붙어 자란 것)', () => {
  const close = (ours: ArrayLike<number>, theirs: ArrayLike<number>, label: string, digits = 4) => {
    expect(ours.length, label).toBe(theirs.length);
    for (let k = 0; k < ours.length; k++) expect(ours[k], `${label} ${k}`).toBeCloseTo(theirs[k], digits);
  };

  it('섬·돌·통나무·버섯·잎·풀 모양이 three 길과 같은 꼭짓점·색인·바람 거리다', async () => {
    const three = await import('./graphics/shapes');
    const ours = await import('./graphics/gpu/shapes');
    const rock = { seed: 7, size: [0.6, 0.4, 0.5] as [number, number, number] };
    const log = { length: 1.2, radius: 0.12 };
    const pairs: [string, import('../../lib/geometry').Geometry, import('three').BufferGeometry][] = [
      ['rock', ours.rockShape(rock), three.rockGeometry(rock)],
      ['bark', ours.logShape(log).bark, three.logGeometry(log).bark],
      ['wood', ours.logShape(log).wood, three.logGeometry(log).wood],
      ['island top', ours.islandShape().top, three.islandGeometry().top],
      ['island soil', ours.islandShape().soil, three.islandGeometry().soil],
      ['toadstool cap', ours.toadstoolShape(0.1, 0.2).cap, three.toadstoolGeometry(0.1, 0.2).cap],
      ['shelf rim', ours.shelfShape(0.15).rim, three.shelfGeometry(0.15).rim],
      ['leaf', ours.leafShape(0.62, 0.3, 0.22, 0.014), three.leafGeometry(0.62, 0.3, 0.22, 0.014)],
      ['tuft', ours.tuftShape(0.024), three.tuftGeometry(0.024)],
    ];
    for (const [label, a, b] of pairs) {
      close(a.attribute('position').array, b.getAttribute('position').array, label);
      close(a.attribute('normal').array, b.getAttribute('normal').array, `${label} normal`, 3);
      expect(a.index ? Array.from(a.index) : null, `${label} index`).toEqual(b.getIndex() ? Array.from(b.getIndex()!.array) : null);
    }
    const sway = ours.tuftShape(0.024).attribute('uv1');
    const theirSway = three.tuftGeometry(0.024).getAttribute('sway');
    for (let i = 0; i < theirSway.count; i++) expect(sway.get(i, 0)).toBeCloseTo(theirSway.getX(i), 6);
  });

  it('잎 인스턴스와 붙어 자란 것이 three 길과 같은 행렬·색이다', async () => {
    const { Vector3, MeshBasicMaterial, InstancedMesh, Mesh: ThreeMesh, Group } = await import('three');
    const { leafInstances } = await import('./graphics/foliage');
    const { createGrowth } = await import('./graphics/growth');
    const { leafInstanceSet, createGrowthScene } = await import('./graphics/gpu/growth');
    const { Vector3: V } = await import('../../lib/math/vector');
    const { Material, Mesh, InstanceSet } = await import('../../lib/scene');
    const { leafShape } = await import('./graphics/gpu/shapes');
    const { leafGeometry } = await import('./graphics/shapes');
    const leaves = [
      { p: [0.1, 0.2, 0.3], up: [0.2, 1, 0.1], spin: 1.3, scale: [0.04, 0.03, 0.05], tint: 0.3 },
      { p: [-0.4, 0.1, 0.2], up: [0, 0.6, 0.8], forward: [0.6, 0.2, -0.7], scale: [0.1, 0.1, 0.1], tint: 0.95 },
    ] as const;
    const norm = (v: readonly number[]) => new Vector3(...(v as [number, number, number])).normalize();
    const theirs = leafInstances(leafGeometry(0.62, 0.3, 0.22, 0.014), new MeshBasicMaterial(), leaves.map((l) => ({ position: new Vector3(...l.p), up: norm(l.up), forward: 'forward' in l ? norm(l.forward) : undefined, spin: 'spin' in l ? l.spin : undefined, scale: l.scale, tint: l.tint })), [0x2f7a3d, 0x7cc44c]);
    const toV = (v: { x: number; y: number; z: number }) => new V(v.x, v.y, v.z);
    const ours = leafInstanceSet(leafShape(0.62, 0.3, 0.22, 0.014), new Material('pbr'), leaves.map((l) => ({ position: new V(...l.p), up: toV(norm(l.up)), forward: 'forward' in l ? toV(norm(l.forward)) : undefined, spin: 'spin' in l ? l.spin : undefined, scale: l.scale, tint: l.tint })), [0x2f7a3d, 0x7cc44c]);
    const stride = ours.stride;
    leaves.forEach((_, i) => {
      close(ours.data.subarray(i * stride, i * stride + 16), theirs.instanceMatrix.array.subarray(i * 16, i * 16 + 16), `matrix ${i}`, 5);
      close(ours.data.subarray(i * stride + 16, i * stride + 19), theirs.instanceColor!.array.subarray(i * 3, i * 3 + 3), `color ${i}`, 5);
    });

    // 붙어 자란 것: 같은 차례의 메시·인스턴스 수와 자리
    const m = () => new MeshBasicMaterial();
    const threeKit = { bark: m(), red: m(), cream: m(), orange: m(), pale: m(), mesh: (g: never, mat: never) => new ThreeMesh(g, mat), leaves: (_shape: 'leaf' | 'moss', l: never[], palette: readonly number[]) => leafInstances(leafGeometry(0.62, 0.3, 0.22, 0.014), m(), l, palette) };
    const g = () => new Material('pbr');
    const ourKit = { bark: g(), red: g(), cream: g(), orange: g(), pale: g(), mesh: (geo: never, mat: never) => new Mesh(geo, mat), leaves: (_shape: 'leaf' | 'moss', l: never[], palette: readonly number[]) => leafInstanceSet(leafShape(0.62, 0.3, 0.22, 0.014), g(), l, palette) };
    const theirGroup = new Group().add(...createGrowth(threeKit as never));
    theirGroup.updateMatrixWorld(true);
    const theirNodes: (InstanceType<typeof ThreeMesh> | InstanceType<typeof InstancedMesh>)[] = [];
    theirGroup.traverse((o) => (o instanceof ThreeMesh ? theirNodes.push(o) : undefined));
    const ourNodes: (InstanceType<typeof Mesh> | InstanceType<typeof InstanceSet>)[] = [];
    for (const n of createGrowthScene(ourKit as never)) {
      n.updateWorld(true);
      n.traverse((o) => (o instanceof Mesh || o instanceof InstanceSet ? ourNodes.push(o) : undefined));
    }
    expect(ourNodes.length).toBe(theirNodes.length);
    ourNodes.forEach((o, i) => {
      const t = theirNodes[i];
      if (o instanceof InstanceSet) {
        expect(t instanceof InstancedMesh, `${i}`).toBe(true);
        const inst = t as InstanceType<typeof InstancedMesh>;
        expect(o.count, `${i} count`).toBe(inst.count);
        for (const k of [0, o.count - 1]) close(o.data.subarray(k * o.stride, k * o.stride + 16), inst.instanceMatrix.array.subarray(k * 16, k * 16 + 16), `${i} leaf ${k}`, 4);
      } else {
        close(o.geometry.attribute('position').array, t.geometry.getAttribute('position').array, `${i} mesh`, 4);
        close(o.world, t.matrixWorld.elements, `${i} world`, 5);
      }
    });
  });
});
