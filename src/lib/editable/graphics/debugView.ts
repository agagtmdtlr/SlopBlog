import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineSegments,
  Mesh,
  SphereGeometry,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import { abs, float, frontFacing, mix, normalView, normalWorldGeometry, select, vec3 } from 'three/tsl';
import { LineBasicNodeMaterial, MeshBasicNodeMaterial, type Node, type Renderer } from 'three/webgpu';
import { srgbToLinear } from '../../shading/node/color';
import { PBR_CLAY } from '../../shading/styles/pbr/pbrMaterial';
import type { RenderMode } from '..';
import { debugLightColor, type DebugLight } from '../debugLight';
import { planDebugDraw, type DebugMaterial } from './debugPlan';

export { planDebugDraw, type DebugDraw } from './debugPlan';
export { debugLightColor, type DebugLight } from '../debugLight';

/**
 * 편집기 렌더 모드의 그리기 (개발 서버에서만, docs/tools/editor.md "렌더 모드"). 콘텐츠가 실제 화면 대신 부른다.
 * 후처리 없이 장면을 캔버스에 바로 그리고, 그리는 동안만 재질을 바꿔 끼웠다가 돌려놓는다 (장면·재질은 그대로 남는다).
 *
 * - `lighting`: 공용 PBR 재질이 회색 흙이 된다 (`PBR_CLAY`). 빛·그림자·스스로 내는 빛은 그대로라 받은 음영만 보인다.
 *   PBR이 아닌 재질(빛나는 화면·하늘 같은 조명을 받지 않는 것)은 그대로 두고, 광원 표시(`DebugLight`)를 더한다
 * - `wireframe`·`normals`: 메시마다 선 재질·법선 색 재질로 바꾼다. 점(먼지)·더하는 빛판·추상화에서 숨는 것(`userData.layoutHidden`, `debugDrawn`이면 그린다)은 숨긴다
 *
 * 정점을 셰이더에서 옮기는 재질(`positionNode`)은 그 노드를 새 재질에 넘겨 같은 모양으로 그린다. 정점 단계를 통째로 쓰는 재질(`vertexNode`)은 숨긴다.
 */

export interface DebugView {
  /** 이 모드로 장면을 캔버스에 그린다. `lights`는 광원 보기에서만 그린다 */
  render(renderer: Renderer, scene: Scene, camera: Camera, mode: Exclude<RenderMode, 'lit'>, lights?: readonly DebugLight[]): void;
  dispose(): void;
}

export function createDebugView(): DebugView {
  const swapped = { wireframe: new WeakMap<Material, Material>(), normals: new WeakMap<Material, Material>() };
  const made: Material[] = [];
  // 월드 면 법선 (뒷면은 뒤집는다). 표시 색 = 법선 * 0.5 + 0.5 (렌더러가 sRGB로 바꾸므로 미리 선형으로 낸다)
  const faceNormal = select(frontFacing, normalWorldGeometry, normalWorldGeometry.negate());
  const replacement = (original: Material, mode: 'wireframe' | 'normals'): Material => {
    let material = swapped[mode].get(original);
    if (material) return material;
    const node = new MeshBasicNodeMaterial();
    if (mode === 'normals') node.colorNode = srgbToLinear(vec3(faceNormal).mul(0.5).add(0.5));
    else {
      node.wireframe = true;
      // 카메라를 마주한 면일수록 밝게: 선이 겹쳐도 앞뒤가 읽힌다
      node.colorNode = vec3(mix(float(0.12), float(0.85), abs(normalView.z)));
    }
    node.side = original.side;
    node.positionNode = ((original as DebugMaterial).positionNode as Node | null | undefined) ?? null;
    material = node;
    swapped[mode].set(original, material);
    made.push(material);
    return material;
  };

  // 광원 표시: 공(빛 색으로 칠한 단색)과 방향 선. 그릴 때마다 모자란 만큼 만든다
  const markers = new Group();
  markers.name = 'debug-lights';
  const ball = new SphereGeometry(1, 16, 12);
  const balls: Mesh<SphereGeometry, MeshBasicNodeMaterial>[] = [];
  const rayGeometry = new BufferGeometry();
  const rayMaterial = new LineBasicNodeMaterial({ vertexColors: true, depthTest: false, transparent: true });
  const rays = new LineSegments(rayGeometry, rayMaterial);
  rays.renderOrder = 1;
  rays.frustumCulled = false;
  markers.add(rays);
  const tint = new Color();
  const placeMarkers = (lights: readonly DebugLight[]) => {
    const points: number[] = [];
    const colors: number[] = [];
    lights.forEach((light, i) => {
      let mesh = balls[i];
      if (!mesh) {
        mesh = new Mesh(ball, new MeshBasicNodeMaterial());
        balls.push(mesh);
        markers.add(mesh);
      }
      const [r, g, b] = debugLightColor(light.color);
      mesh.material.color.setRGB(r, g, b);
      mesh.position.set(light.position[0], light.position[1], light.position[2]);
      mesh.scale.setScalar(light.radius);
      mesh.visible = true;
      if (!light.direction) return;
      const length = light.length ?? light.radius * 8;
      const [x, y, z] = light.position;
      const [dx, dy, dz] = light.direction;
      points.push(x, y, z, x + dx * length, y + dy * length, z + dz * length);
      tint.setRGB(r, g, b);
      colors.push(tint.r, tint.g, tint.b, tint.r * 0.3, tint.g * 0.3, tint.b * 0.3);
    });
    for (let i = lights.length; i < balls.length; i++) balls[i].visible = false;
    rayGeometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    rayGeometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    rays.visible = points.length > 0;
  };

  return {
    render(renderer, scene, camera, mode, lights = []) {
      const hidden: Object3D[] = [];
      const kept: [Mesh, Material | Material[]][] = [];
      scene.traverseVisible((object) => {
        const draw = planDebugDraw(object, mode);
        if (draw === 'hide') hidden.push(object);
        else if (draw === 'swap') {
          const mesh = object as Mesh;
          kept.push([mesh, mesh.material]);
          const wanted = mode === 'normals' ? 'normals' : 'wireframe';
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => replacement(m, wanted)) : replacement(mesh.material, wanted);
        }
      });
      for (const object of hidden) object.visible = false;
      const clay = PBR_CLAY.value;
      if (mode === 'lighting') {
        PBR_CLAY.value = 1;
        placeMarkers(lights);
        scene.add(markers);
      }
      try {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      } finally {
        PBR_CLAY.value = clay;
        markers.removeFromParent();
        for (const object of hidden) object.visible = true;
        for (const [mesh, material] of kept) mesh.material = material;
      }
    },
    dispose() {
      for (const material of made) material.dispose();
      made.length = 0;
      for (const mesh of balls) mesh.material.dispose();
      ball.dispose();
      rayGeometry.dispose();
      rayMaterial.dispose();
    },
  };
}
