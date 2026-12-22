import { WebGLCoordinateSystem } from 'three';
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  Discard,
  dot,
  Fn,
  If,
  max,
  normalize,
  select,
  sqrt,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu';
import type { FieldLook } from '../graphics/fieldMaterial';
import type { FieldFrame } from './fieldFrame';
import type { WakeUniforms } from './wake';


/**
 * 임포스터 구 (GLSL `sphere.vert`·`sphere.frag`의 TSL판). 구 하나를 카메라를 향한 사각형 하나로 그리고,
 * 픽셀마다 카메라에서 쏜 광선이 구에 닿는 점을 구해 법선과 깊이를 만든다 (닿지 않으면 버린다).
 * 사각형은 구의 가운데를 지나는 평면에 놓고, 원근에서 보이는 윤곽(카메라에서 구에 닿는 원뿔)이 꼭 들어가는 크기로 키운다.
 * 깊이를 직접 써서 구끼리, 그리고 다른 물체와 바르게 겹친다.
 *
 * 인스턴스 속성: `aSphere`(가운데 xyz, 반지름), `aColor`(sRGB 색, 바이트 정규화), `aMaterial`(재질 번호).
 */
export function createSphereMaterial(look: FieldLook, frame: FieldFrame, wake: WakeUniforms | null = null): MeshBasicNodeMaterial {
  const corner = attribute('position', 'vec2');
  const aSphere = attribute('aSphere', 'vec4');
  const aColor = attribute('aColor', 'vec4');
  const aMaterial = attribute('aMaterial', 'float');
  const cameraPos = frame.cameraPos;

  const radius = aSphere.w;
  // 포인터에 밀린 자리에 그린다. 무늬는 제자리 좌표(`vHome`)로 정해 흐르는 동안에도 개체에 붙어 있다
  const center = wake ? aSphere.xyz.add(wake.offset(aSphere.xyz, radius, cameraPos)) : aSphere.xyz;
  const toCamera = cameraPos.sub(center);
  const dist = toCamera.length();
  // 사각형이 놓일 월드 자리
  const world = Fn(() => {
    const forward = toCamera.div(dist).toVar();
    const helper = select(forward.y.abs().greaterThan(0.99), vec3(1, 0, 0), vec3(0, 1, 0));
    const right = normalize(cross(helper, forward)).toVar();
    const up = cross(forward, right);
    // 윤곽 원뿔이 가운데 평면을 자르는 원의 반지름
    const size = radius.mul(dist).div(sqrt(dist.mul(dist).sub(radius.mul(radius))));
    return center.add(right.mul(corner.x).add(up.mul(corner.y)).mul(size));
  })();

  const vWorld = varying(world, 'vSphereWorld');
  const vSphere = varying(vec4(center, radius), 'vSphereCenter').setInterpolation('flat');
  const vHome = varying(aSphere.xyz, 'vSphereHome').setInterpolation('flat');
  const vColor = varying(aColor.rgb, 'vSphereColor').setInterpolation('flat');
  const vMaterial = varying(aMaterial, 'vSphereMaterial').setInterpolation('flat');

  const material = new MeshBasicNodeMaterial();
  // 카메라가 구 안에 있으면 그리지 않는다 (클립 공간 밖으로 보낸다).
  const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  material.vertexNode = select(dist.lessThanEqual(radius.mul(1.001)), vec4(2, 2, 2, 1), clip);
  material.side = DoubleSide;

  /** 카메라에서 이 픽셀로 쏜 광선이 구에 닿는 점. `h`가 음수면 닿지 않는다. */
  const ray = () => {
    const dir = normalize(vWorld.sub(cameraPos));
    const oc = cameraPos.sub(vSphere.xyz);
    const b = dot(oc, dir);
    const c = dot(oc, oc).sub(vSphere.w.mul(vSphere.w));
    const h = b.mul(b).sub(c);
    const t = b.negate().sub(sqrt(max(h, 0)));
    return { dir, h, t, hit: cameraPos.add(dir.mul(t)) };
  };

  material.fragmentNode = Fn(() => {
    const { dir, h, t, hit } = ray();
    If(h.lessThan(0), () => {
      Discard();
    });
    const n = hit.sub(vSphere.xyz).div(vSphere.w).toVar();
    // 구는 돌지 않으므로 개체 좌표는 가운데에서 본 자리다. 구마다 옮겨 무늬가 겹치지 않게 한다.
    const localPos = hit.sub(vSphere.xyz).add(vHome.mul(0.37));
    const color = look.shade({
      id: vMaterial.add(0.5).toInt(),
      cluster: vColor,
      n,
      v: dir.negate(),
      worldPos: hit,
      localPos,
      localNormal: n,
    });
    return frame.finish(color, t);
  })();

  // 깊이는 구에 닿는 점의 것 (렌더러 좌표계에 따라 클립 z를 0~1로 옮긴다).
  material.depthNode = Fn(({ renderer }: { renderer: { coordinateSystem: number } }) => {
    const { hit } = ray();
    const clipHit = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(hit, 1)));
    const z = clipHit.z.div(clipHit.w);
    return renderer.coordinateSystem === WebGLCoordinateSystem ? z.mul(0.5).add(0.5) : z;
  })();
  return material;
}

