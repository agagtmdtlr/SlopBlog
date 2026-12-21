import { Mesh as ThreeMesh, MeshBasicMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { Material, Mesh, type Node } from '../scene';
import { createHandheldModel } from './graphics/handheldModel';
import { createHandheldScene } from './model';

describe('게임기 모델 두 그리기 길', () => {
  it('three 없는 판(gpu 길)은 three 길과 같은 메시 차례·꼭짓점·월드 자리·재질 색을 짓는다', () => {
    const titleCanvas = { width: 400, height: 100 } as unknown as HTMLCanvasElement;
    const theirColors: number[] = [];
    const three = createHandheldModel(
      {
        plastic: (o) => {
          const m = new MeshBasicMaterial();
          m.userData.color = o.color;
          return m;
        },
        picture: () => ({ material: new MeshBasicMaterial(), texture: new Texture() }),
      },
      { lcdCanvas: titleCanvas, titleCanvas, depth: 12 },
    );
    const ours = createHandheldScene(
      {
        plastic: (o) => new Material('pbr', { color: o.color }),
        picture: (which) => new Material('unlit', { which: which === 'lcd' ? 0 : 1 }),
      },
      { titleAspect: 4, depth: 12 },
    );
    const theirs: ThreeMesh[] = [];
    three.root.updateMatrixWorld(true);
    three.root.traverse((o) => {
      if (o instanceof ThreeMesh) {
        theirs.push(o);
        theirColors.push((o.material as MeshBasicMaterial).userData.color ?? -1);
      }
    });
    const mine: Mesh[] = [];
    ours.root.updateWorld(true);
    ours.root.traverse((n: Node) => n instanceof Mesh && mine.push(n));
    expect(mine.length).toBe(theirs.length);
    mine.forEach((m, i) => {
      const a = m.geometry.attribute('position').array;
      const b = theirs[i].geometry.getAttribute('position').array;
      expect(a.length, `${i} ${m.name}`).toBe(b.length);
      for (let k = 0; k < a.length; k++) expect(a[k], `${i} ${m.name} ${k}`).toBeCloseTo(b[k], 4);
      const ib = theirs[i].geometry.getIndex();
      expect(m.geometry.index ? Array.from(m.geometry.index) : null, `${i} ${m.name} index`).toEqual(ib ? Array.from(ib.array) : null);
      for (let k = 0; k < 16; k++) expect(m.world[k], `${i} ${m.name} world ${k}`).toBeCloseTo(theirs[i].matrixWorld.elements[k], 6);
      expect(m.material.get('color') ?? -1, `${i} ${m.name} color`).toBe(theirColors[i]);
      expect(m.castShadow, `${i} ${m.name} shadow`).toBe(theirs[i].castShadow);
      expect(m.renderOrder).toBe(theirs[i].renderOrder);
    });
  });

  it('누른 버튼은 내려가고 십자 버튼은 기운다. 고른 메시로 버튼을 찾는다', () => {
    const ours = createHandheldScene({ plastic: () => new Material('pbr'), picture: () => new Material('unlit') }, { titleAspect: 4 });
    const [display] = ours.pickables;
    expect(ours.controlAt(display, [0, 0, 0])).toBe('screen');
    ours.hold('a', true);
    for (let i = 0; i < 30; i++) ours.update(1 / 60);
    expect(ours.update(1 / 60)).toBe(false);
    ours.hold('right', true);
    expect(ours.update(1 / 60)).toBe(true);
  });
});
