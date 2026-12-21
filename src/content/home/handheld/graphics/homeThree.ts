import { AdditiveBlending, MeshBasicMaterial, type Material as ThreeMaterial, type Object3D } from 'three';
import type { Material, Node } from '../../../../lib/scene';
import { ThreeMirror } from '../../../../lib/scene/graphics/three';
import type { HomeMaterialSpec } from '../look/homeMaterial';
import type { HomeUnlitSpec } from '../look/homeUnlit';
import type { SteamUniforms } from '../look/mug';
import { homeNodeShaders } from './pbr';
import { homeMaterial, homeThreeTexture } from './homeMaterial';

/**
 * 메인 페이지 소품의 scene 노드 트리 → three 길 객체 (docs/plans/webgpuPort/homePort.md "소품 모양"). 소품은 모양을 scene 데이터로 한 번만 짓고
 * (`look/`), three 길은 이 거울이 three 객체를 짓는다. 재질은 scene 재질에 단 값 묶음(`userData.home`)을 `homeMaterial`로 바꾼다.
 * 움직이는 소품은 노드를 고치고, 보기가 그리기 전에 `syncHomeThree()`로 바뀐 것만 옮긴다.
 */
const mirror = new ThreeMirror({ material: homeThreeMaterial });

/** 소품 노드의 three 객체 (같은 노드는 늘 같은 객체) */
export function homeThreeObject(node: Node): Object3D {
  return mirror.object(node);
}

/** 이미 지은 노드의 three 객체 (트리 안 노드를 따로 쥘 때: 의자 `swivel` 따위) */
export function homeThreeFind(node: Node): Object3D {
  const object = mirror.find(node);
  if (!object) throw new Error(`아직 three 객체를 짓지 않은 노드: ${node.name}`);
  return object;
}

/** scene 재질의 three 재질 (거울 밖 three 메시가 같은 재질을 쓸 때: 의자에 걸친 옷 단추) */
export function homeThreeMaterialOf(material: Material): ThreeMaterial {
  return mirror.materialOf(material);
}

/** 노드 하나만 three 객체에 옮긴다 (그리기 직전에 자세를 고치는 소품) */
export function syncHomeThreeNode(node: Node): void {
  mirror.syncNode(node);
}

/** 그리기 전에 부른다: 고친 노드(자리·보임·꼭짓점)를 three 객체에 옮긴다 */
export function syncHomeThree(): void {
  mirror.sync();
}

function homeThreeMaterial(material: Material): ThreeMaterial {
  const steam = material.userData.homeSteam as SteamUniforms | undefined;
  if (steam) return homeNodeShaders().steam.createSteamNodeMaterial(steam);
  const unlit = material.userData.homeUnlit as HomeUnlitSpec | undefined;
  if (unlit) {
    const basic = new MeshBasicMaterial({ toneMapped: unlit.toneMapped ?? true });
    if (unlit.map) basic.map = homeThreeTexture(unlit.map);
    if (unlit.opacity !== undefined) basic.opacity = unlit.opacity;
    if (unlit.transparent) basic.transparent = true;
    if (unlit.depthWrite === false) basic.depthWrite = false;
    if (unlit.blending === 'additive') basic.blending = AdditiveBlending;
    basic.color.fromArray(liveRgb(unlit.color));
    return basic;
  }
  const spec = material.userData.home as HomeMaterialSpec | undefined;
  if (!spec) throw new Error(`메인 페이지 소품 재질이 아니다: ${material.label}`);
  return homeMaterial(spec);
}

/** 빛 안 받는 재질의 바뀌는 색을 three 재질에 옮긴다 (그리기 직전에 색을 고치는 소품: 웹캠 표시등) */
export function syncHomeThreeUnlit(material: Material): void {
  const unlit = material.userData.homeUnlit as HomeUnlitSpec | undefined;
  if (unlit) (mirror.materialOf(material) as MeshBasicMaterial).color.fromArray(liveRgb(unlit.color));
}

function liveRgb(color: HomeUnlitSpec['color']): readonly number[] {
  return 'value' in color ? color.value : color;
}
