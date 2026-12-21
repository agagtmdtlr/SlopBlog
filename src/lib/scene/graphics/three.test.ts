import { describe, expect, it } from 'vitest';
import { Mesh as ThreeMesh, MeshBasicMaterial } from 'three';
import { boxGeometry } from '../../geometry';
import { Material, Mesh, Node } from '..';
import { ThreeMirror } from './three';

describe('scene 노드 → three 거울', () => {
  it('트리·자리·그림자 표시를 옮기고 같은 재질·지오메트리는 함께 쓴다', () => {
    let asked = 0;
    const mirror = new ThreeMirror({ material: () => (asked++, new MeshBasicMaterial()) });
    const material = new Material('unlit');
    const geometry = boxGeometry();
    const root = new Node('root').setPosition(1, 2, 3);
    const a = new Mesh(geometry, material);
    a.castShadow = true;
    a.renderOrder = 2;
    const b = new Mesh(geometry, material).setRotation(0, Math.PI / 2, 0);
    root.add(a, b);
    const object = mirror.object(root);
    expect(object.name).toBe('root');
    expect(object.position.toArray()).toEqual([1, 2, 3]);
    const [ta, tb] = object.children as ThreeMesh[];
    expect(ta.castShadow).toBe(true);
    expect(ta.renderOrder).toBe(2);
    expect(ta.geometry).toBe(tb.geometry);
    expect(ta.material).toBe(tb.material);
    expect(asked).toBe(1);
    expect(tb.quaternion.y).toBeCloseTo(Math.SQRT1_2, 6);
    expect(mirror.object(root)).toBe(object);
  });

  it('sync는 바뀐 자리·보임·재질만 옮긴다', () => {
    const mirror = new ThreeMirror({ material: (m) => new MeshBasicMaterial({ name: m.label }) });
    const mesh = new Mesh(boxGeometry(), new Material('unlit', {}, 'one'));
    const three = mirror.object(mesh) as ThreeMesh;
    mesh.setPosition(0, 5, 0);
    mesh.visible = false;
    mesh.material = new Material('unlit', {}, 'two');
    mirror.sync();
    expect(three.position.y).toBe(5);
    expect(three.visible).toBe(false);
    expect((three.material as MeshBasicMaterial).name).toBe('two');
  });

  it('syncNode는 그 노드 하나만 옮긴다', () => {
    const mirror = new ThreeMirror({ material: () => new MeshBasicMaterial() });
    const root = new Node('root');
    const child = new Mesh(boxGeometry(), new Material('unlit'));
    root.add(child);
    const three = mirror.object(root);
    root.setPosition(1, 0, 0);
    child.setPosition(0, 2, 0);
    mirror.syncNode(child);
    expect(three.children[0].position.y).toBe(2);
    expect(three.position.x).toBe(0);
  });
});
