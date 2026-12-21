import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  type Material,
  Mesh,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../../math/random';
import type { SceneLights } from '../../shading';
import { createPbrNodeMaterial } from '../../shading/node';
import { PROP_COLORS, type PropKind } from '..';

/**
 * 공용 소품의 모양 (docs/lib/props.md). 칸 단위, 밑동이 원점이다. 파스텔 색 PBR이라 수채화 후처리가 그 위에 얹힌다.
 * 고정 색 재질은 색마다 한 벌을 함께 쓰고, 바꿀 수 있는 한 색(`accent`)은 쓰는 곳이 재질을 넘긴다 (오브젝트마다 색을 바꿀 수 있게).
 */

/** sRGB 16진 → 선형 RGB (재질 바탕색) */
export const linearColor = (hex: number): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** 파스텔 색 (선형). 저절로 자라는 숲도 나무 색을 여기서 가져간다 */
export const PROP_LINEAR = {
  wall: linearColor(PROP_COLORS.wall),
  roofs: PROP_COLORS.roofs.map(linearColor),
  door: linearColor(PROP_COLORS.door),
  trunk: linearColor(PROP_COLORS.trunk),
  pine: linearColor(PROP_COLORS.pine),
  leaf: linearColor(PROP_COLORS.leaf),
  rock: linearColor(PROP_COLORS.rock),
  towerWhite: linearColor(PROP_COLORS.towerWhite),
  towerRed: linearColor(PROP_COLORS.towerRed),
  lamp: linearColor(PROP_COLORS.lamp),
} as const;

/** 종류마다 바꿀 수 있는 색 부분의 거칠기 (바위만 더 거칠다) */
export const ACCENT_ROUGHNESS: Readonly<Record<PropKind, number>> = { house: 0.8, lighthouse: 0.8, pine: 0.8, roundTree: 0.8, rock: 0.9 };

/** 낮은 폴리곤 조각: 면마다 법선을 따로 두고 (색인 없는 도형) 자리를 옮긴다 */
function flatPiece(geometry: BufferGeometry, x = 0, y = 0, z = 0): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.translate(x, y, z);
  flat.computeVertexNormals();
  return flat;
}

/** 조각들을 한 도형으로 합친다 (조각은 지운다) */
function mergePieces(pieces: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  if (!merged) throw new Error('나무 조각을 합치지 못했다');
  return merged;
}

/** 나무 한 그루의 줄기와 잎 도형 (손으로 놓는 나무와 저절로 자라는 숲이 같은 모양을 쓴다). 칸 단위, 밑동이 원점 */
export function treeParts(kind: 'pine' | 'roundTree'): { trunk: BufferGeometry; crown: BufferGeometry } {
  if (kind === 'pine') {
    const tiers: [number, number, number][] = [
      [1.0, 1.6, 1.3],
      [0.8, 1.4, 2.0],
      [0.55, 1.2, 2.6],
    ];
    return {
      trunk: flatPiece(new CylinderGeometry(0.15, 0.2, 0.9, 6), 0, 0.45, 0),
      crown: mergePieces(tiers.map(([radius, height, y]) => flatPiece(new ConeGeometry(radius, height, 7), 0, y, 0))),
    };
  }
  const crown = new IcosahedronGeometry(1.1, 0);
  crown.scale(1, 0.9, 1);
  return {
    trunk: flatPiece(new CylinderGeometry(0.18, 0.24, 1.1, 6), 0, 0.55, 0),
    crown: mergePieces([flatPiece(crown, 0, 1.85, 0), flatPiece(new IcosahedronGeometry(0.6, 0), 0.55, 2.35, 0.2)]),
  };
}

/** 지은 소품 하나: 무리와 그 도형 (쓰는 곳이 다 쓰면 `dispose`로 도형을 지운다. 재질은 `PropShapes`가 가진다) */
export interface BuiltProp {
  readonly group: Group;
  dispose(): void;
}

/** 소품을 짓는 곳. 고정 색 재질은 색마다 한 벌을 함께 쓰고 `dispose`로 지운다 */
export class PropShapes {
  private readonly materials = new Map<string, Material>();

  constructor(private readonly lights: SceneLights) {}

  /** 고정 색 재질 (색·거칠기마다 한 벌) */
  material(color: readonly [number, number, number], roughness = 0.8): Material {
    const key = `${color.join(',')}:${roughness}`;
    let material = this.materials.get(key);
    if (!material) {
      material = createPbrNodeMaterial({ lights: this.lights, baseColor: color, roughness });
      this.materials.set(key, material);
    }
    return material;
  }

  /** 종류 하나를 짓는다. `accent`는 바꿀 수 있는 색 부분의 재질, `seed`는 바위 모양 */
  build(kind: PropKind, accent: Material, seed = 1): BuiltProp {
    const geometries: BufferGeometry[] = [];
    const shape = (geometry: BufferGeometry): BufferGeometry => {
      const flat = geometry.index ? geometry.toNonIndexed() : geometry;
      if (flat !== geometry) geometry.dispose();
      flat.computeVertexNormals();
      geometries.push(flat);
      return flat;
    };
    const mesh = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
      const m = new Mesh(geometry, material);
      m.position.set(x, y, z);
      return m;
    };
    const fixed = (color: readonly [number, number, number], roughness?: number) => this.material(color, roughness);
    const group = new Group();
    switch (kind) {
      case 'house': {
        group.add(mesh(shape(new BoxGeometry(2.4, 1.6, 1.8)), fixed(PROP_LINEAR.wall), 0, 0.8, 0));
        // 지붕: 세모 기둥 (옆으로 눕힌 세 모 원기둥, 꼭짓점이 위)
        const roof = new CylinderGeometry(1.3, 1.3, 2.8, 3, 1, false, Math.PI / 2);
        roof.rotateZ(Math.PI / 2);
        group.add(mesh(shape(roof), accent, 0, 1.6 + 0.65, 0));
        group.add(mesh(shape(new BoxGeometry(0.5, 0.8, 0.08)), fixed(PROP_LINEAR.door), 0.4, 0.4, -0.92));
        group.add(mesh(shape(new BoxGeometry(0.35, 0.9, 0.35)), fixed(PROP_LINEAR.wall), -0.7, 2.5, 0.3));
        break;
      }
      case 'lighthouse':
        group.add(mesh(shape(new CylinderGeometry(0.55, 0.8, 4, 10)), fixed(PROP_LINEAR.towerWhite), 0, 2, 0));
        for (const y of [1.3, 2.7]) group.add(mesh(shape(new CylinderGeometry(0.66 - y * 0.045, 0.7 - y * 0.045, 0.55, 10)), accent, 0, y, 0));
        group.add(mesh(shape(new CylinderGeometry(0.5, 0.5, 0.6, 10)), fixed(PROP_LINEAR.lamp, 0.3), 0, 4.3, 0));
        group.add(mesh(shape(new ConeGeometry(0.75, 0.7, 10)), accent, 0, 4.95, 0));
        break;
      case 'pine':
      case 'roundTree': {
        const { trunk, crown } = treeParts(kind);
        geometries.push(trunk, crown);
        group.add(mesh(trunk, fixed(PROP_LINEAR.trunk)), mesh(crown, accent));
        break;
      }
      case 'rock':
        group.add(mesh(shape(rockGeometry(seed)), accent, 0, 0.35, 0));
        break;
    }
    return {
      group,
      dispose: () => {
        for (const geometry of geometries) geometry.dispose();
      },
    };
  }

  dispose(): void {
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }
}

/** 씨앗으로 꼭짓점을 밀어 낸 바위 (같은 씨앗이면 같은 모양) */
function rockGeometry(seed: number): BufferGeometry {
  const geometry = new DodecahedronGeometry(0.9, 0);
  const random = createRandom(seed * 977 + 13);
  const position = geometry.getAttribute('position');
  // 같은 자리의 꼭짓점은 같은 만큼 밀어 틈이 나지 않게 한다
  const pushed = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
    let push = pushed.get(key);
    if (push === undefined) {
      push = 0.8 + random() * 0.4;
      pushed.set(key, push);
    }
    position.setXYZ(i, position.getX(i) * push * 1.25, position.getY(i) * push * 0.7, position.getZ(i) * push);
  }
  return geometry;
}
