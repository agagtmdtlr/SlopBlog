import { MeshBasicMaterial, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PROP_COLORS, PROP_INFO, PROP_KINDS, hexRgb, isPropKind, pickIndex } from '.';
import { PropShapes } from './graphics/propShapes';
import { PROP_LINEAR_COLORS, propParts } from './shapes';
import { PROP_LINEAR } from './graphics/propShapes';

describe('공용 소품', () => {
  it('종류마다 이름·바꿀 색·높이가 있다', () => {
    for (const kind of PROP_KINDS) expect(PROP_INFO[kind].label.length).toBeGreaterThan(0);
    expect(isPropKind('house')).toBe(true);
    expect(isPropKind('box')).toBe(false);
    expect(hexRgb(0xff8000)).toEqual([1, 128 / 255, 0]);
    expect(pickIndex('house-1', PROP_COLORS.roofs.length)).toBe(pickIndex('house-1', PROP_COLORS.roofs.length));
  });

  it('지으면 밑동이 원점이고, 바꿀 색 부분은 넘긴 재질을 쓴다. 바위는 씨앗마다 모양이 다르다', () => {
    const lights = { sun: { direction: new Vector3(0, 1, 0), color: new Vector3(1, 1, 1) }, ambient: { sky: new Vector3(), ground: new Vector3() } };
    const shapes = new PropShapes(lights);
    const accent = new MeshBasicMaterial();
    for (const kind of PROP_KINDS) {
      const { group, dispose } = shapes.build(kind, accent);
      const meshes: Mesh[] = [];
      group.traverse((o) => o instanceof Mesh && meshes.push(o));
      expect(meshes.some((m) => m.material === accent), kind).toBe(true);
      group.updateMatrixWorld(true);
      const lowest = Math.min(...meshes.map((m) => (m.geometry.computeBoundingBox(), m.geometry.boundingBox!.min.y + m.position.y)));
      expect(lowest, kind).toBeGreaterThan(-0.4);
      expect(lowest, kind).toBeLessThan(0.1);
      dispose();
    }
    const top = (seed: number) => {
      const { group, dispose } = shapes.build('rock', accent, seed);
      const mesh = group.children[0] as Mesh;
      const y = (mesh.geometry.getAttribute('position').getY(0));
      dispose();
      return y;
    };
    expect(top(1)).not.toBe(top(2));
    shapes.dispose();
  });

  it('three 없는 판(gpu 길)은 three 길과 같은 조각·꼭짓점·자리·색을 짓는다', () => {
    const lights = { sun: { direction: new Vector3(0, 1, 0), color: new Vector3(1, 1, 1) }, ambient: { sky: new Vector3(), ground: new Vector3() } };
    const shapes = new PropShapes(lights);
    const accent = new MeshBasicMaterial();
    for (const kind of PROP_KINDS) {
      const { group, dispose } = shapes.build(kind, accent, 3);
      const meshes = group.children as Mesh[];
      const parts = propParts(kind, 3);
      expect(parts.length, kind).toBe(meshes.length);
      parts.forEach((part, i) => {
        const theirs = meshes[i].geometry.getAttribute('position').array;
        const ours = part.geometry.attribute('position').array;
        expect(ours.length, `${kind} ${i}`).toBe(theirs.length);
        for (let k = 0; k < ours.length; k++) expect(ours[k]).toBeCloseTo(theirs[k], 5);
        expect(part.position).toEqual(meshes[i].position.toArray());
        expect(part.material === 'accent', `${kind} ${i}`).toBe(meshes[i].material === accent);
      });
      dispose();
    }
    expect(PROP_LINEAR_COLORS.wall).toEqual(PROP_LINEAR.wall);
    shapes.dispose();
  });
});
