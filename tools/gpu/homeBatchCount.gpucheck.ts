import { describe, expect, it, vi } from 'vitest';
import { RenderContext, materialState, stateKey } from '../../src/lib/render';
import { fakeGpu, flush } from '../../src/lib/render/testing/fakeGpu';
import { installFakeDom } from './fakeDom';

/**
 * 메인 방 정적 묶음 후보 세기 (docs/plans/staticBatch.md "지금 숫자"). 가짜 GPU로 장면을 짓고 몇 초어치 프레임을 돌려
 * 움직이는 메시를 가려낸 뒤, 묶을 수 있는 메시를 묶음 열쇠별로 세고, 실제 묶음을 켠 뒤의 그리기 수를 적는다.
 * 모델(R2)은 불러오지 않는다 (Node에서 받지 않음): 숫자는 코드로 짓는 방·책상·소품 몫이다.
 */
vi.useFakeTimers({ now: new Date('2026-12-21T19:30:00+09:00'), toFake: ['Date', 'performance'] });
installFakeDom();

/** 묶음이 받는 재질 타입 (계획서 "묶는 대상") */
const BATCHABLE = new Set(['pbr', 'unlit']);

interface Row {
  readonly name: string;
  readonly type: string;
  readonly material: number;
  readonly valueKey: string;
  readonly key: string;
  readonly cast: boolean;
  readonly why: string | null;
}

describe('메인 방 정적 묶음 후보', () => {
  it('움직이는 메시를 가려내고 묶음 열쇠별로 센다', async () => {
    const { HomeGpuScene } = await import('../../src/content/home/handheld/graphics/gpu/homeGpuScene');
    const fake = fakeGpu({ width: 320, height: 240 });
    const render = new RenderContext(fake.gpu, { onError: (e) => console.error(e) });
    const scene = new HomeGpuScene(render, 'GameBlog');
    let stats = render.render(scene.view());
    for (let i = 0; i < 20 && stats.pending > 0; i++) {
      await flush();
      scene.update(i / 30);
      stats = render.render(scene.view());
    }
    const meshes: { node: any; first: Float64Array; version: number }[] = [];
    scene.nodes.root.traverseVisible((node) => {
      if ((node as { kind?: string }).kind === 'mesh') meshes.push({ node, first: Float64Array.from(node.world as ArrayLike<number>), version: (node as any).geometry.version });
    });
    // 4초어치 (30fps) 돌려 자리가 바뀐 메시를 찾는다
    for (let i = 0; i < 120; i++) {
      scene.update(1 + i / 30);
      render.render(scene.view());
    }
    const rows: Row[] = meshes.map(({ node, first, version }) => {
      const material = node.material;
      const entry = render.materials.entry(material.type);
      const state = materialState(entry.type, material);
      const moved = Array.from(node.world as ArrayLike<number>).some((v, i) => Math.abs(v - first[i]) > 1e-9);
      const reshaped = node.geometry.version !== version;
      const why =
        node.instanceCount !== 1 ? 'instanceCount'
        : node.constructor.name === 'SkinnedMesh' ? 'skinned'
        : !BATCHABLE.has(material.type) ? `type ${material.type}`
        : state.bucket === 'transparent' || state.bucket === 'overlay' ? state.bucket
        : moved ? 'moves'
        : reshaped ? 'reshapes'
        : null;
      const values = [...material.names()].sort().map((n: string) => `${n}=${JSON.stringify(material.get(n))}`).join(',');
      const textures = ['map', 'normalMap', 'metalRoughMap', 'wear'].map((n) => {
        const t = material.texture(n);
        return t ? (t as { id?: number; name?: string }).id ?? (t as { name?: string }).name ?? 'tex' : '-';
      });
      const defines = material.defines().map(([n, v]: [string, unknown]) => `${n}:${v}`).join(',');
      const tail = `${node.castShadow ? 'C' : '-'}${node.receiveShadow ? 'R' : '-'}|${node.renderOrder}|${node.frustumCulled}|${[...node.geometry.attributes.keys()].sort().join('+')}|${stateKey(state)}`;
      return {
        name: node.name || node.parent?.name || '?',
        type: material.type,
        material: material.id,
        valueKey: `${material.type}|${values}|${textures.join(',')}|${defines}|${tail}`,
        key: `${material.id}|${tail}`,
        cast: node.castShadow,
        why,
      };
    });
    const out = (label: string, v: unknown) => console.log(`${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
    out('장면 그리기 (마지막 프레임)', stats);
    out('보이는 메시', rows.length);
    const reasons: Record<string, number> = {};
    for (const r of rows) reasons[r.why ?? 'candidate'] = (reasons[r.why ?? 'candidate'] ?? 0) + 1;
    out('까닭별', reasons);
    const candidates = rows.filter((r) => !r.why);
    const groups = (keyOf: (r: Row) => string) => {
      const map = new Map<string, Row[]>();
      for (const r of candidates) map.set(keyOf(r), [...(map.get(keyOf(r)) ?? []), r]);
      const batches = [...map.values()].filter((g) => g.length >= 2);
      const members = batches.reduce((n, g) => n + g.length, 0);
      return { keys: map.size, batches: batches.length, members, drawsAfter: rows.length - members + batches.length, top: batches.sort((a, b) => b.length - a.length).slice(0, 8).map((g) => `${g[0].name}×${g.length}`) };
    };
    out('같은 재질 객체로 묶으면', groups((r) => r.key));
    out('같은 재질 값으로 묶으면', groups((r) => r.valueKey));
    out('그림자 던지는 후보', candidates.filter((r) => r.cast).length);
    const moving = rows.filter((r) => r.why === 'moves' || r.why === 'reshapes').map((r) => r.name);
    out('움직이는 메시', [...new Set(moving)].join(', '));
    const types: Record<string, number> = {};
    for (const r of rows.filter((r) => r.why?.startsWith('type'))) types[r.type] = (types[r.type] ?? 0) + 1;
    out('묶지 않는 타입', types);
    // 실제 묶음 (`addScene`의 `batch`, docs/lib/render/batching.md): 판단이 다 묶을 때까지 돌린 뒤의 장면 그리기
    let after = render.render(scene.view());
    for (let i = 0; i < 120; i++) {
      await flush();
      scene.update(5 + i / 30);
      after = render.render(scene.view());
    }
    out('묶은 뒤 장면 그리기', after);
    out('묶음', render.batching.stats);
    expect(rows.length).toBeGreaterThan(100);
    expect(after.draws).toBeLessThan(stats.draws);
    scene.dispose();
    render.dispose();
  });
});
