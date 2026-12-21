import { CanvasTexture, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three/webgpu';
import { texture, uv, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LABEL_SIZE, labelCenter, labelRowV, MATERIAL_STYLES } from '../styles';
import { drawMaterialLabels } from './labelArt';

/** 이름표 판 아홉 장을 한 메시로 합친 모양: 판마다 자기 칸 위 자리, 그림의 자기 줄 uv */
function labelGeometry(): BufferGeometry {
  const parts = MATERIAL_STYLES.map((_, i) => {
    const plane = new PlaneGeometry(LABEL_SIZE.width, LABEL_SIZE.height);
    const [v0, v1] = labelRowV(i);
    const uvs = plane.getAttribute('uv');
    for (let k = 0; k < uvs.count; k++) uvs.setY(k, uvs.getY(k) > 0.5 ? v1 : v0);
    plane.translate(...labelCenter(i));
    return plane;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * 칸마다 몸 위에 뜬 재질 이름표 (docs/content/materials.md). 판 아홉 장이 한 메시·그림 한 장이라 그리기 호출 하나다.
 * 이름표는 칸과 함께 돌지 않고 카메라를 정면으로 본다. 빛과 상관없는 글자색 그대로 그린다.
 */
export function createMaterialLabels(): { mesh: Mesh; dispose(): void } {
  const map = new CanvasTexture(drawMaterialLabels());
  map.colorSpace = SRGBColorSpace;
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.fragmentNode = vec4(texture(map, uv()));
  const geometry = labelGeometry();
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
