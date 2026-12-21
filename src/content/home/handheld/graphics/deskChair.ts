import { BufferGeometry, Group, type Material, Matrix4, Mesh } from 'three';
import type { HomeTexture } from '../look/homeMaterial';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { CHAIR, chairNodes } from '../look/chair';
import { DESK, finish, knitColorMap, knitNormalMap } from './studentDesk';
import { homeThreeFind, homeThreeMaterialOf, homeThreeObject } from './homeThree';

export { CHAIR, chairNodes, type ChairNodes } from '../look/chair';

export interface DeskChair {
  readonly group: Group;
  /**
   * 돌아가는 윗부분 (가스 기둥 쇠 기둥·좌판·등받이·가디건, 2026-12-14 사용자 요청: 끌어서 의자를 돌리기). 그룹 원점에서 z축(기둥)으로 돈다.
   * 돌림은 `rotation.z`이고 범위·따라가기는 `../chairSwivel.ts`. 받침·기둥 덮개는 `group`에 그대로 있다.
   */
  readonly swivel: Group;
  /** 누르면 돌리기를 시작하는 메시 (받침까지 의자 전부). 걸친 옷은 불러온 뒤 `garment`로 온다 */
  readonly meshes: readonly Mesh[];
  /** 걸친 옷을 다 불러와 `swivel`에 넣었을 때 그 메시들 (못 불러오면 빈 배열) */
  readonly garment: Promise<readonly Mesh[]>;
}

/** 학생 회전의자 하나 (three 길). 의자는 `look/chair.ts`의 scene 노드 한 벌이고, 걸친 옷(glTF)만 여기서 불러 단다 */
export function createDeskChair(): DeskChair {
  const nodes = chairNodes();
  const chair = homeThreeObject(nodes.group) as Group;
  const swivel = homeThreeFind(nodes.swivel) as Group;
  const lit = { boost: DESK.bodyBoost, fill: DESK.fillBoost };
  const pvc = homeThreeMaterialOf(nodes.pvc);
  const meshes: Mesh[] = [];
  chair.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  const { sheen, relief, fill } = CHAIR.garment;
  const ribMaps = { map: knitColorMap('rib'), normalMap: knitNormalMap('rib') };
  const knit = (maps: { map: HomeTexture; normalMap: HomeTexture }, color?: number) =>
    finish({ ...maps, color, normalScale: relief, roughness: 0.97, wear: 'fabric', doubleSided: true, sheen, sheenRoughness: 0.6, ...lit, fill: lit.fill * fill });
  const garment = loadGarment({
    cardigan: knit({ map: knitColorMap('argyle'), normalMap: knitNormalMap('argyle') }),
    cardigan_rib: knit(ribMaps, CHAIR.garment.rib),
    cardigan_neck: knit(ribMaps, CHAIR.garment.neck),
    cardigan_buttons: pvc,
  })
    .then(({ model, meshes: worn }) => {
      swivel.add(model);
      return worn;
    })
    .catch((error: unknown) => {
      console.warn('의자에 걸친 옷을 불러오지 못했다', error);
      return [];
    });
  return { group: chair, swivel, meshes, garment };
}

/**
 * 등받이에 입혀 둔 니트 가디건 (리소스 `handheld/chair-cardigan`, 2026-12-16 사용자 요청: 팔·몸통이 이어진 메시를 천 시뮬레이션으로
 * 늘어뜨리고 구워서 다시 쓰기). 다 처진 모양을 Blender 스크립트(`tools/blender/chairCardigan.py`)가 굽고 여기서는 읽기만 한다.
 * 모델은 미터 단위이고 원점·축이 `swivel`과 같다 (glTF라 y 위로 눕혀 있다). 몸판·고무단(밑단과 소맷부리)·목둘레(앞섶까지)·단추 메시 넷이고 재질은 이름으로 여기서 입힌다.
 */
async function loadGarment(materials: Readonly<Record<string, Material>>): Promise<{ model: Group; meshes: Mesh[] }> {
  const { scene: model } = await new GLTFLoader().loadAsync(assetUrl('handheld/chair-cardigan'));
  model.name = 'chairCardigan';
  model.rotation.x = Math.PI / 2;
  model.scale.setScalar(CHAIR.garment.scale);
  const meshes: Mesh[] = [];
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    (child.material as Material).dispose();
    child.material = materials[child.name] ?? materials.cardigan;
    child.castShadow = true;
    meshes.push(child);
  });
  return { model, meshes };
}

/**
 * 부품을 재질마다 한 메시로 합친다: 그리기 호출이 재질 수만큼만 든다 (의자는 받침 1 + 돌아가는 윗부분 5). 부품 자리는 정점에 굽는다.
 * 모두 그림자를 드리운다. 선풍기(`deskFan.ts`)도 쓴다.
 */
export function mergeByMaterial(parts: Group): Group {
  parts.updateMatrixWorld(true);
  const toGroup = new Matrix4().copy(parts.matrixWorld).invert();
  const byMaterial = new Map<Material, BufferGeometry[]>();
  parts.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = (object.geometry as BufferGeometry).index ? (object.geometry as BufferGeometry).toNonIndexed() : (object.geometry as BufferGeometry).clone();
    geometry.applyMatrix4(new Matrix4().multiplyMatrices(toGroup, object.matrixWorld));
    const material = object.material as Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), geometry]);
    (object.geometry as BufferGeometry).dispose();
  });
  const merged = new Group();
  merged.name = parts.name;
  for (const [material, geometries] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(geometries), material);
    for (const geometry of geometries) geometry.dispose();
    mesh.castShadow = true;
    merged.add(mesh);
  }
  return merged;
}
