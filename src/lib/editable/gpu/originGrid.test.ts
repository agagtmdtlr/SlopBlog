import { describe, expect, it } from 'vitest';
import { DEFAULT_MATERIAL_STATE, MaterialRegistry, type RenderContext } from '../../render';
import { Mesh, type Scene } from '../../scene';
import { gridAxes, ORIGIN_GRID, OriginGrid } from './originGrid';
import { planSceneDebugDraw } from './renderModes';

const fakeRender = () => {
  const scenes: Scene[] = [];
  const render = {
    materials: new MaterialRegistry(),
    addScene: (scene: Scene) => void (scenes.includes(scene) || scenes.push(scene)),
    removeScene: (scene: Scene) => void scenes.splice(scenes.indexOf(scene), 1),
  };
  return { render: render as unknown as RenderContext, scenes };
};

describe('원점 그리드', () => {
  it('위쪽이 +Y면 월드 X·Z 평면이다', () => {
    expect(gridAxes([0, 1, 0]).x).toEqual([1, 0, 0]);
    gridAxes([0, 1, 0]).z.forEach((v, i) => expect(v).toBeCloseTo([0, 0, 1][i]));
  });

  it('기울어진 위쪽, X와 나란한 위쪽, 쓸 수 없는 위쪽에서도 서로 수직인 단위 축을 준다', () => {
    for (const up of [[0, 0.6, 0.8], [1, 0, 0], [0.3, -2, 0.1], [0, 0, 0], [NaN, 0, 0]] as const) {
      const { x, up: n, z } = gridAxes(up);
      const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      for (const v of [x, n, z]) expect(Math.hypot(...v)).toBeCloseTo(1);
      expect(dot(x, n)).toBeCloseTo(0);
      expect(dot(x, z)).toBeCloseTo(0);
      expect(dot(n, z)).toBeCloseTo(0);
    }
  });

  it('한 화면에만 붙고, 옮기거나 끄면 앞 화면에서 빠진다', () => {
    const [content, abstract] = [fakeRender(), fakeRender()];
    const grid = new OriginGrid();
    grid.show(content.render);
    grid.show(content.render);
    expect(content.scenes).toHaveLength(1);
    grid.show(abstract.render, [0, 0, 1]);
    expect([content.scenes.length, abstract.scenes.length]).toEqual([0, 1]);
    expect(abstract.render.materials.has(ORIGIN_GRID.name)).toBe(true);
    grid.show(null);
    expect(abstract.scenes).toHaveLength(0);
  });

  it('와이어·노멀·광원 보기에서도 그대로 그린다', () => {
    const { render, scenes } = fakeRender();
    new OriginGrid().show(render);
    const mesh = scenes[0].children[0] as Mesh;
    for (const mode of ['lighting', 'wireframe', 'normals'] as const) expect(planSceneDebugDraw(mesh, mesh.geometry, mesh.material, DEFAULT_MATERIAL_STATE, mode)).toBe('keep');
  });
});
