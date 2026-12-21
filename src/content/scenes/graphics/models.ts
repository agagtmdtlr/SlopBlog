import { Box3, type Material, Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { findAssetUrl } from '../../../lib/assets/assetUrl';
import type { SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';

/**
 * 씬에 놓는 모델 파일 (docs/content/scenes.md "모델 파일", 6단계). 리소스(R2, `assets/manifest.json`의 모델)를 이름으로 한 번 불러와
 * 오브젝트마다 복제한다 (도형은 함께 쓰고, 뼈가 있으면 뼈째 복제). 모델에 든 재질은 그림·색·거칠기·금속성을 받아 공용 PBR 재질로 바꾸고
 * 같은 모델의 복제끼리 함께 쓴다 (씬의 해·둘레 빛을 받게). 가장 긴 변이 한 칸(1)이 되게 줄이고, 밑동 가운데를 원점에 둔다.
 */
export interface LoadedModel {
  /** 맞춘 크기·자리로 둘러싼 새 복제 (부르는 쪽 것). 모델에 든 재질은 `original`에 기억해 둔다 */
  instance(): Object3D;
}

/** 복제의 메시마다 모델에 든 재질 (씬 재질에서 돌아올 때 쓴다) */
const ORIGINAL = 'sceneModelMaterial';

/** 메시가 모델에 든 재질로 돌아간다 */
export function useModelMaterial(root: Object3D): void {
  root.traverse((o) => {
    if (o instanceof Mesh && o.userData[ORIGINAL]) o.material = o.userData[ORIGINAL] as Material;
  });
}

/** 메시마다 같은 재질을 입힌다 */
export function useMaterial(root: Object3D, material: Material): void {
  root.traverse((o) => {
    if (o instanceof Mesh) o.material = material;
  });
}

export class ModelLibrary {
  private readonly loaded = new Map<string, Promise<LoadedModel>>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly loader = new GLTFLoader();

  constructor(private readonly lights: SceneLights) {}

  /** 리소스 이름의 모델 (한 번만 불러온다). 목록에 없거나 못 불러오면 거절된다 */
  load(asset: string): Promise<LoadedModel> {
    let found = this.loaded.get(asset);
    if (!found) {
      found = this.fetch(asset);
      this.loaded.set(asset, found);
    }
    return found;
  }

  private async fetch(asset: string): Promise<LoadedModel> {
    const url = findAssetUrl(asset);
    if (!url) throw new Error(`리소스 목록에 모델 ${asset}가 없다`);
    const { scene } = await this.loader.loadAsync(url);
    // 모델에 든 재질을 공용 PBR로 (같은 재질은 한 번만)
    const converted = new Map<Material, Material>();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const originals = Array.isArray(o.material) ? o.material : [o.material];
      const next = originals.map((m: Material) => {
        let made = converted.get(m);
        if (!made) {
          const source = m as Partial<MeshStandardMaterial>;
          made = createPbrNodeMaterial({
            lights: this.lights,
            baseColor: source.color ? [source.color.r, source.color.g, source.color.b] : [1, 1, 1],
            roughness: source.roughness ?? 0.7,
            metallic: source.metalness ?? 0,
            ...(source.map ? { map: source.map } : {}),
            ...(source.normalMap ? { normalMap: source.normalMap } : {}),
          });
          converted.set(m, made);
          if (source.map) this.owned.push(source.map);
          if (source.normalMap) this.owned.push(source.normalMap);
          this.owned.push(made);
        }
        return made;
      });
      o.material = Array.isArray(o.material) ? next : next[0];
      this.owned.push(o.geometry);
    });
    for (const m of converted.keys()) m.dispose();
    // 가장 긴 변이 1, 밑동 가운데가 원점
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const longest = Math.max(size.x, size.y, size.z) || 1;
    const scale = 1 / longest;
    const center = box.getCenter(new Vector3());
    return {
      instance: () => {
        const copy = cloneSkinned(scene);
        copy.traverse((o) => {
          if (o instanceof Mesh) o.userData[ORIGINAL] = o.material;
        });
        copy.scale.setScalar(scale);
        copy.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        return copy;
      },
    };
  }

  dispose(): void {
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
    this.loaded.clear();
  }
}
