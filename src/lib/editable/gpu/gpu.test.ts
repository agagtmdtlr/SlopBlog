import { describe, expect, it } from 'vitest';
import { boxGeometry, Geometry, planeGeometry, wireframeIndex } from '../../geometry';
import { DEFAULT_MATERIAL_STATE } from '../../render/materialType';
import { Material, Mesh, Node } from '../../scene';
import { planSceneDebugDraw } from './renderModes';
import { planScenePick, ScenePicker } from './scenePicker';
import { Ray } from '../../math';

const box = (material = new Material('pbr')) => new Mesh(boxGeometry(), material);
const state = DEFAULT_MATERIAL_STATE;

describe('와이어 색인', () => {
  it('삼각형의 변을 한 번씩 낸다 (나눠 갖는 변은 하나)', () => {
    // 판 하나 = 삼각형 둘, 변 다섯 (네 변 + 대각선)
    const lines = wireframeIndex(planeGeometry());
    expect(lines.length).toBe(10);
    const nonIndexed = planeGeometry().toNonIndexed();
    // 색인 없는 판은 꼭짓점을 나눠 갖지 않아 변 여섯
    expect(wireframeIndex(nonIndexed).length).toBe(12);
    const cube = wireframeIndex(boxGeometry());
    // 상자: 면 6 × (4 변 + 대각선 1), 면끼리 꼭짓점을 나눠 갖지 않는다
    expect(cube.length).toBe(6 * 5 * 2);
  });

  it('삼각형이 아니면 빈 색인', () => {
    const lines = new Geometry();
    lines.topology = 'line-list';
    lines.setAttribute('position', new Float32Array(6), 3);
    expect(wireframeIndex(lines).length).toBe(0);
  });
});

describe('렌더 모드 그리기 (gpu 길)', () => {
  it('실제·광원은 그대로, 광원은 점만 숨긴다', () => {
    const mesh = box();
    expect(planSceneDebugDraw(mesh, mesh.geometry, mesh.material, state, 'lit')).toBe('keep');
    expect(planSceneDebugDraw(mesh, mesh.geometry, mesh.material, state, 'lighting')).toBe('keep');
    const dust = new Geometry();
    dust.topology = 'point-list';
    expect(planSceneDebugDraw(mesh, dust, mesh.material, state, 'lighting')).toBe('hide');
  });

  it('와이어·노멀은 바꾸고, 더하는 빛판·외곽선·숨는 것·정점이 짓는 것은 숨긴다', () => {
    const mesh = box();
    expect(planSceneDebugDraw(mesh, mesh.geometry, mesh.material, state, 'wireframe')).toBe('swap');
    expect(planSceneDebugDraw(mesh, mesh.geometry, mesh.material, { ...state, blend: 'additive' }, 'normals')).toBe('hide');
    expect(planSceneDebugDraw(mesh, mesh.geometry, new Material('outline'), state, 'wireframe')).toBe('hide');
    const sky = box();
    sky.userData.layoutHidden = true;
    expect(planSceneDebugDraw(sky, sky.geometry, sky.material, state, 'wireframe')).toBe('hide');
    sky.userData.debugDrawn = true;
    expect(planSceneDebugDraw(sky, sky.geometry, sky.material, state, 'wireframe')).toBe('swap');
    const pane = box();
    pane.userData.debugClear = true;
    expect(planSceneDebugDraw(pane, pane.geometry, pane.material, state, 'wireframe')).toBe('swap');
    expect(planSceneDebugDraw(pane, pane.geometry, pane.material, state, 'normals')).toBe('hide');
    const grass = box();
    grass.instanceCount = 400;
    expect(planSceneDebugDraw(grass, grass.geometry, grass.material, state, 'normals')).toBe('hide');
  });
});

describe('편집기 고르기 (gpu 길)', () => {
  it('메시는 가장 가까운 대상 뿌리의 번호를 받고, 대상이 아닌 불투명 메시는 0으로 가린다', () => {
    const root = new Node();
    const magazine = new Node();
    const cover = box();
    magazine.add(cover);
    const handheld = new Node();
    const body = box();
    const button = new Node();
    const key = box();
    button.add(key);
    handheld.add(body, button);
    const wall = box();
    const glass = box();
    const steam = box();
    steam.userData.pickable = false;
    magazine.add(steam);
    root.add(magazine, handheld, wall, glass);
    const plan = planScenePick(
      root,
      [
        { id: 'magazine', node: magazine },
        { id: 'handheld', node: handheld },
        { id: 'button', node: button },
      ],
      (m) => m === glass.material,
    );
    const codeOf = (mesh: Mesh) => plan.find((m) => m.mesh === mesh)?.code;
    expect(codeOf(cover)).toBe(1);
    expect(codeOf(body)).toBe(2);
    expect(codeOf(key)).toBe(3);
    expect(codeOf(wall)).toBe(0);
    expect(codeOf(glass)).toBeUndefined();
    expect(codeOf(steam)).toBeUndefined();
  });

  it('광선에 가까운 대상부터, 가리는 메시 뒤는 고르지 않는다', () => {
    const root = new Node();
    const near = new Node();
    near.add(box().setPosition(0, 0, 0));
    const far = new Node();
    far.add(box().setPosition(0, 0, -3));
    const wall = box().setPosition(0, 0, -6);
    const hidden = new Node();
    hidden.add(box().setPosition(0, 0, -9));
    root.add(near, far, wall, hidden);
    const targets = [
      { id: 'near', node: near },
      { id: 'far', node: far },
      { id: 'hidden', node: hidden },
    ];
    const ray = new Ray([0, 0, 5], [0, 0, -1]);
    const picker = new ScenePicker();
    expect(picker.pickRay(root, targets, ray, 8)).toEqual(['near', 'far']);
    expect(picker.pickRay(root, targets, ray, 1)).toEqual(['near']);
  });
});
