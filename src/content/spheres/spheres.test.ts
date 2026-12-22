import { describe, expect, it } from 'vitest';
import { FlyCamera } from '../../lib/camera/flyCamera';
import { fieldSpec, splitField } from './field';
import { aimDirection, nearestHit } from './objects/aim';
import { BurstPool } from './objects/burst';
import { PointerWake, WAKE_SEGMENTS, WAKE_STRIDE } from './objects/wake';
import { MESH_SHAPE_KINDS, buildSphereField } from './objects/sphereField';
import { SPHERES_TUNING } from './tuning';

describe('구체 들판', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SPHERES_TUNING.problems).toEqual([]);
  });

  it('같은 값이면 같은 배치이고, 구는 범위 안 반지름을 갖는다', () => {
    const spec = { ...fieldSpec(), count: 5000 };
    const a = buildSphereField(spec);
    const b = buildSphereField(spec);
    expect(a.bounds).toEqual(b.bounds);
    expect(a.kinds).toEqual(b.kinds);
    expect(a.colors).toEqual(b.colors);
    expect(a.bounds.length).toBe(5000 * 4);
    for (let i = 0; i < 5000; i++) {
      const r = a.bounds[i * 4 + 3];
      expect(r).toBeGreaterThanOrEqual(spec.radius[0]);
      expect(r).toBeLessThanOrEqual(spec.radius[1]);
      expect(Number.isFinite(a.bounds[i * 4])).toBe(true);
      const q = a.rotations.subarray(i * 4, i * 4 + 4);
      expect(Math.hypot(q[0], q[1], q[2], q[3])).toBeCloseTo(1, 5);
    }
  });

  it('도형 몫만큼 메시 모양이 섞이고, 나누면 구와 도형이 빠짐없이 갈린다', () => {
    const field = buildSphereField({ ...fieldSpec(), count: 20000, shapeShare: 0.5 });
    const perKind = new Array(MESH_SHAPE_KINDS.length + 1).fill(0);
    for (const kind of field.kinds) perKind[kind]++;
    expect(perKind[0] / 20000).toBeGreaterThan(0.45);
    expect(perKind[0] / 20000).toBeLessThan(0.55);
    for (let k = 1; k < perKind.length; k++) expect(perKind[k]).toBeGreaterThan(1000);
    const { spheres, shapes } = splitField(field);
    expect(spheres.kinds.length + shapes.kinds.length).toBe(20000);
    expect(spheres.kinds.every((k) => k === 0)).toBe(true);
    expect(shapes.kinds.every((k) => k !== 0)).toBe(true);
  });
});

describe('FlyCamera', () => {
  it('바라보는 방향으로 날아간다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(0, -200); // 위를 본다
    camera.steer(1, 0);
    for (let i = 0; i < 240; i++) camera.fixedStep(1 / 120);
    const [x, y, z] = camera.position;
    expect(y).toBeGreaterThan(0);
    expect(z).toBeLessThan(0);
    expect(Math.abs(x)).toBeLessThan(1e-6);
  });

  it('E·Q는 바라보는 방향과 상관없이 곧장 위아래로 난다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(400, 300); // 옆 아래를 본다
    camera.steer(0, 0, 1);
    for (let i = 0; i < 240; i++) camera.fixedStep(1 / 120);
    const [x, y, z] = camera.position;
    expect(y).toBeGreaterThan(0);
    expect(Math.hypot(x, z)).toBeLessThan(1e-9);
    camera.steer(0, 0, -1);
    for (let i = 0; i < 960; i++) camera.fixedStep(1 / 120);
    expect(camera.position[1]).toBeLessThan(0);
  });

  it('Shift면 boost배 빠르게 날고, 여러 방향을 함께 눌러도 빠르기는 같다', () => {
    const fly = (forward: number, strafe: number, rise: number, fast: boolean) => {
      const camera = new FlyCamera([0, 0, 0]);
      camera.steer(forward, strafe, rise, fast);
      for (let i = 0; i < 1200; i++) camera.fixedStep(1 / 120);
      const [x, y, z] = camera.position;
      return Math.hypot(x, y, z);
    };
    expect(fly(1, 0, 0, true) / fly(1, 0, 0, false)).toBeCloseTo(3, 6);
    expect(fly(1, 1, 1, false)).toBeCloseTo(fly(1, 0, 0, false), 6);
  });

  it('위쪽은 시선과 수직이다', () => {
    const camera = new FlyCamera([0, 0, 0]);
    camera.applyLook(300, 450);
    const view = camera.view(1, 70, 400);
    const look = camera.look;
    const dot = look[0] * view.up[0] + look[1] * view.up[1] + look[2] * view.up[2];
    expect(Math.abs(dot)).toBeLessThan(1e-9);
  });
});

describe('클릭 폭발', () => {
  const spec = { count: 2000, reach: 40, seconds: 2 };
  const distances = (pool: BurstPool, origin: readonly number[]) =>
    Array.from({ length: pool.count }, (_, i) => Math.hypot(...[0, 1, 2].map((k) => pool.field.bounds[i * 4 + k] - origin[k])));
  const run = (pool: BurstPool, seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) pool.step(0.05);
    pool.update();
  };

  it('누른 점에서 태어나 사방으로 퍼지고, 멈춘 뒤에도 남는다', () => {
    const pool = new BurstPool(10000, fieldSpec());
    const origin = [10, -5, 3] as const;
    pool.explode(origin, spec);
    expect(pool.count).toBe(2000);
    expect(Math.max(...distances(pool, origin))).toBeLessThan(1e-4);
    run(pool, 0.4);
    const early = distances(pool, origin).reduce((a, b) => a + b) / 2000;
    run(pool, 2);
    const late = distances(pool, origin);
    expect(late.reduce((a, b) => a + b) / 2000).toBeGreaterThan(early);
    expect(Math.max(...late)).toBeLessThanOrEqual(spec.reach + 1e-3);
    // 여덟 방향에 고르게 있다
    const octants = new Array(8).fill(0);
    for (let i = 0; i < 2000; i++) octants[[0, 1, 2].reduce((o, k) => o + (pool.field.bounds[i * 4 + k] > origin[k] ? 1 << k : 0), 0)]++;
    for (const n of octants) expect(n).toBeGreaterThan(180);
    expect(pool.moving).toBe(false);
    const { version } = pool;
    pool.step(1);
    pool.update();
    expect(pool.version).toBe(version);
    for (let i = 0; i < 2000; i++) expect(pool.field.bounds[i * 4 + 3]).toBeGreaterThanOrEqual(fieldSpec().radius[0] - 1e-6);
  });

  it('자리가 다 차면 오래된 것부터 바꾸고, 옛 폭발이 새 개체를 움직이지 않는다', () => {
    const pool = new BurstPool(3000, fieldSpec());
    pool.explode([0, 0, 0], spec);
    run(pool, 0.2);
    pool.explode([1000, 0, 0], spec);
    run(pool, 3);
    expect(pool.count).toBe(3000);
    const near = Array.from({ length: 3000 }, (_, i) => pool.field.bounds[i * 4]).filter((x) => x > 900).length;
    expect(near).toBe(2000);
    expect(pool.kindCount).toEqual([...pool.kindCapacity]);
  });

  it('배치 뒤에 이어 그리고, 컬링과 수에 든다', async () => {
    const { SphereLayer } = await import('./graphics/sphereLayer');
    const { ShapeLayer } = await import('./graphics/shapeLayer');
    const { spheresEnvironment } = await import('./index');
    const canvas = { clientWidth: 160, clientHeight: 90 } as HTMLCanvasElement;
    const { spheres, shapes } = splitField(buildSphereField({ ...fieldSpec(), count: 1000 }));
    const pool = new BurstPool(4000, fieldSpec());
    const layers = [new SphereLayer(spheres, canvas, undefined, pool), new ShapeLayer(shapes, canvas, undefined, pool)];
    const camera = new FlyCamera([0, 0, 2000]);
    const draw = () => {
      for (const layer of layers) layer.update({ camera: camera.view(1, 70, 450), environment: spheresEnvironment() });
      return layers.reduce((n, layer) => n + layer.stats.visible, 0);
    };
    expect(draw()).toBe(0);
    pool.explode([0, 0, 1900], { ...spec, reach: 20 });
    run(pool, 3);
    expect(draw()).toBe(2000);
    expect(layers.reduce((n, layer) => n + layer.stats.total, 0)).toBe(3000);
    camera.applyLook(Math.PI / 0.0025, 0); // 뒤를 본다
    expect(draw()).toBe(0);
  });

  it('gpu 길도 배치 뒤에 폭발 개체를 이어 그린다', async () => {
    const { SpheresGpuScene } = await import('./graphics/gpu/spheresGpuScene');
    const { RenderContext } = await import('../../lib/render');
    const render = Object.create(RenderContext.prototype, {
      materials: { value: { register() {} } },
      addScene: { value() {} },
      shaders: { value: { register() {} } },
    }) as InstanceType<typeof RenderContext>;
    const pool = new BurstPool(4000, fieldSpec());
    const field = splitField(buildSphereField({ ...fieldSpec(), count: 1000 }));
    const scene = new SpheresGpuScene(render, { clientWidth: 160, clientHeight: 90 } as HTMLCanvasElement, { ...field, burst: pool });
    const camera = new FlyCamera([0, 0, 2000]).view(1, 70, 450);
    pool.explode([0, 0, 1900], { ...spec, reach: 20 });
    run(pool, 3);
    scene.sync(camera, 0);
    const { set } = scene.spheres;
    expect(set.count).toBe(pool.kindCount[0]);
    expect(scene.shapes.sets.map((s) => s.count)).toEqual(pool.kindCount.slice(1));
    expect(scene.spheres.stats.total + scene.shapes.stats.total).toBe(3000);
    // 첫 칸은 첫 폭발 구의 자리·반지름이다
    const first = pool.field.kinds.indexOf(0);
    expect([...set.data.subarray(0, 4)]).toEqual([...pool.field.bounds.subarray(first * 4, first * 4 + 4)]);
  });

  it('포인터가 가리키는 방향의 가장 가까운 개체를 맞힌다', () => {
    const view = new FlyCamera([0, 0, 0]).view(1, 90, 400);
    expect(aimDirection(view, 0, 0, 2)[2]).toBeCloseTo(-1, 6);
    const corner = aimDirection(view, 1, 1, 2);
    expect(corner[0] / -corner[2]).toBeCloseTo(2, 5);
    expect(corner[1] / -corner[2]).toBeCloseTo(1, 5);
    const bounds = new Float32Array([0, 0, -50, 2, 0, 0, -20, 1, 5, 0, -10, 1, 0, 0, 10, 1]);
    expect(nearestHit(bounds, 4, [0, 0, 0], [0, 0, -1], 100)).toBeCloseTo(19, 5);
    expect(nearestHit(bounds, 4, [0, 0, 0], [0, 0, -1], 15)).toBeNull();
    expect(nearestHit(bounds, 4, [0, 0, 0], [0, 1, 0], 100)).toBeNull();
  });
});

describe('포인터 반응', () => {
  const at = (yaw: number) => [Math.sin(yaw), 0, -Math.cos(yaw)] as const;
  const sweep = (wake: PointerWake, from: number, to: number, seconds: number) => {
    const n = Math.round(seconds * 120);
    for (let i = 1; i <= n; i++) wake.step(1 / 120, [0, 0, 0], at(from + ((to - from) * i) / n), 2);
  };
  const strengths = (wake: PointerWake) => Array.from({ length: WAKE_SEGMENTS }, (_, i) => wake.segments[i * WAKE_STRIDE + 3]);

  it('대고 있으면 벌어지기만 하고, 움직이면 물살이 남았다가 잦아든다', () => {
    const wake = new PointerWake();
    sweep(wake, 0.3, 0.3, 1.5);
    expect(wake.hover[0]).toBeCloseTo(Math.sin(0.3), 5);
    expect(wake.hover[3]).toBeGreaterThan(0.95);
    expect(wake.flowing).toBe(false);
    sweep(wake, 0.3, 1, 0.5);
    expect(wake.flowing).toBe(true);
    expect(Math.max(...strengths(wake))).toBeGreaterThan(0.3);
    sweep(wake, 1, 1, 3);
    expect(wake.flowing).toBe(false);
    expect(Math.max(...strengths(wake))).toBe(0);
    for (let i = 0; i < 240; i++) wake.step(1 / 120, [0, 0, 0], null, 2);
    expect(wake.hover[3]).toBeLessThan(0.01);
  });

  it('세기는 튀지 않고, 자리를 돌려 쓸 때도 이미 잦아든 토막만 바꾼다', () => {
    const wake = new PointerWake();
    let before = strengths(wake);
    for (let i = 0; i < 1200; i++) {
      wake.step(1 / 120, [0, 0, 0], at(Math.sin(i / 40)), 2);
      const now = strengths(wake);
      for (let k = 0; k < WAKE_SEGMENTS; k++) expect(Math.abs(now[k] - before[k])).toBeLessThan(0.05);
      before = now;
    }
  });

  it('흐르는 동안에만 컬링 시야를 넓힌다', async () => {
    const { cullMatrix } = await import('./graphics/cullView');
    const view = new FlyCamera([0, 0, 0]).view(1, 70, 450);
    const canvas = { clientWidth: 160, clientHeight: 90 } as HTMLCanvasElement;
    const wake = new PointerWake();
    sweep(wake, 0, 0, 0.5);
    expect(cullMatrix(view, canvas, wake)).toEqual(cullMatrix(view, canvas));
    sweep(wake, 0, 0.5, 0.5);
    const wide = cullMatrix(view, canvas, wake);
    const plain = cullMatrix(view, canvas);
    expect(wide[0]).toBeLessThan(plain[0]);
    expect(wide[5]).toBeLessThan(plain[5]);
  });

  it('두 길의 셰이더를 GPU 없이 만들 수 있다', async () => {
    const { FieldFrame } = await import('./shaders/fieldFrame');
    const { FieldMaterialLook } = await import('./shaders/material');
    const { createSphereMaterial } = await import('./shaders/sphere');
    const { createShapeMaterial, createShapeSpin } = await import('./shaders/shape');
    const { WakeUniforms } = await import('./shaders/wake');
    const { SHAPE_MATERIAL, SPHERE_MATERIAL } = await import('./graphics/gpu/fieldTypes');
    const wake = new WakeUniforms(new PointerWake());
    wake.update();
    expect(createSphereMaterial(new FieldMaterialLook(), new FieldFrame(), wake).vertexNode).not.toBeNull();
    expect(createShapeMaterial(new FieldMaterialLook(), new FieldFrame(), createShapeSpin(), wake).vertexNode).not.toBeNull();
    for (const type of [SPHERE_MATERIAL, SHAPE_MATERIAL]) {
      const slot = type.params.find((p) => p.name === 'wakeSegments');
      expect((slot?.count ?? 0) * 4).toBe(new PointerWake().segments.length);
    }
  });
});

describe('디버그 패널 글', () => {
  it('전체·층·모양별 그린 수 / 전체 수와 컬링 상태를 보인다', async () => {
    const { formatPanel } = await import('./graphics/debugPanel');
    const stats = (visible: number, total: number) => ({ total, visible, cellsInside: 1, cellsPartial: 2, cellsOutside: 3, ranges: 1, milliseconds: 0.5 });
    const text = formatPanel({ spheres: stats(100, 1000), shapes: stats(50, 1000), perShape: [{ name: 'cube', drawn: 50, total: 1000 }], culling: true });
    expect(text).toMatch(/all\s+150 \/\s+2,000\s+7\.5%/);
    expect(text).toMatch(/sphere\s+100 \/\s+1,000\s+10\.0%/);
    expect(text).toMatch(/cube\s+50 \/\s+1,000/);
    expect(text).toContain('culling ON');
  });
});

describe('재질', () => {
  it('TSL 재질을 GPU 없이 만들 수 있고, 갈래는 구·도형이 함께 쓴다', async () => {
    const { FieldFrame } = await import('./shaders/fieldFrame');
    const { FieldMaterialLook } = await import('./shaders/material');
    const { createSphereMaterial } = await import('./shaders/sphere');
    const { createShapeMaterial, createShapeSpin } = await import('./shaders/shape');
    const { HoloLook } = await import('./holo/graphics/holoLook');
    for (const look of [new FieldMaterialLook(), new HoloLook()]) {
      const frame = new FieldFrame();
      expect(createSphereMaterial(look, frame).fragmentNode).not.toBeNull();
      expect(createShapeMaterial(look, frame, createShapeSpin()).fragmentNode).not.toBeNull();
    }
  });

  it('재질 표는 툰 하나와 공용 프리셋 PBR이다', async () => {
    const { FIELD_MATERIALS, materialTable } = await import('./objects/materials');
    const table = materialTable();
    expect(table).toHaveLength(FIELD_MATERIALS.length);
    expect(table[0].params[2]).toBe(-2);
    for (const row of table.slice(1)) expect(row.params[2]).toBeGreaterThanOrEqual(-1);
  });

  it('비중대로 고르고, 비중을 바꿔도 자리·모양은 그대로다', async () => {
    const { FIELD_MATERIALS, materialPicker } = await import('./objects/materials');
    const pick = materialPicker([0, 1, 0, 3]);
    expect(pick(0)).toBe(1);
    expect(pick(0.3)).toBe(3);
    expect(materialPicker([0, 0])(0.5)).toBe(0);

    const even = buildSphereField({ ...fieldSpec(), count: 9000, materialWeights: FIELD_MATERIALS.map(() => 1) });
    const perMaterial = new Array(FIELD_MATERIALS.length).fill(0);
    for (const m of even.materials) perMaterial[m]++;
    for (const n of perMaterial) expect(n).toBeGreaterThan(800);

    const goldOnly = buildSphereField({ ...fieldSpec(), count: 9000, materialWeights: FIELD_MATERIALS.map((m) => (m.id === 'gold' ? 1 : 0)) });
    expect(goldOnly.bounds).toEqual(even.bounds);
    expect(goldOnly.kinds).toEqual(even.kinds);
    const gold = FIELD_MATERIALS.findIndex((m) => m.id === 'gold');
    expect(goldOnly.materials.every((m) => m === gold)).toBe(true);
  });
});
