import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cos,
  Fn,
  normalGeometry,
  normalize,
  positionGeometry,
  sin,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { rotateByQuat } from '../../../lib/shading/node';
import type { FieldLook } from '../graphics/fieldMaterial';
import type { FieldFrame } from './fieldFrame';
import type { WakeUniforms } from './wake';

type V3 = Node<'vec3'>;

const spinY = Fn(([angle, v]: [Node<'float'>, V3]) => {
  const c = cos(angle);
  const s = sin(angle);
  return vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
});

/** 도형이 도는 시각(초)과 가장 빠른 각속도 (라디안/초). 층이 프레임마다 채운다. */
export interface ShapeSpin {
  time: Node<'float'> & { value: number };
  spinMax: Node<'float'> & { value: number };
}

export function createShapeSpin(): ShapeSpin {
  return { time: uniform(0) as unknown as ShapeSpin['time'], spinMax: uniform(0) as unknown as ShapeSpin['spinMax'] };
}

/**
 * 구가 아닌 모양을 인스턴싱해 그린다 (GLSL `shape.vert`·`shape.frag`의 TSL판). 기본 메시는 감싸는 구가 반지름 1이고,
 * 개체마다 자리·크기·자세·도는 빠르기를 받는다. 개체는 자기 Y축으로 돈 뒤 처음 자세로 놓인다.
 * 감싸는 구는 돌아도 같으므로 CPU 컬링은 도는 것을 몰라도 된다.
 *
 * 인스턴스 속성: `aOffset`(자리 xyz, 크기), `aRotation`(처음 자세 쿼터니언), `aColor`(sRGB 색, a: 도는 빠르기 0~1이 -최대~+최대, 바이트 정규화), `aMaterial`(재질 번호).
 */
export function createShapeMaterial(look: FieldLook, frame: FieldFrame, spin: ShapeSpin, wake: WakeUniforms | null = null): MeshBasicNodeMaterial {
  const aOffset = attribute('aOffset', 'vec4');
  const aRotation = attribute('aRotation', 'vec4');
  const aColor = attribute('aColor', 'vec4');
  const aMaterial = attribute('aMaterial', 'float');

  const angle = spin.time.mul(aColor.a.mul(2).sub(1)).mul(spin.spinMax);
  const place = (v: V3) => rotateByQuat(aRotation, spinY(angle, v));
  const center = wake ? aOffset.xyz.add(wake.offset(aOffset.xyz, aOffset.w, frame.cameraPos)) : aOffset.xyz;
  const world = center.add(place(positionGeometry).mul(aOffset.w));

  const vWorld = varying(world, 'vShapeWorld');
  const vNormal = varying(place(normalGeometry), 'vShapeNormal');
  const vColor = varying(aColor.rgb, 'vShapeColor').setInterpolation('flat');
  const vMaterial = varying(aMaterial, 'vShapeMaterial').setInterpolation('flat');
  // 개체 자신의 좌표(돌기 전, 월드 단위)의 자리와 법선. 무늬가 개체에 붙어 돈다. 자리는 개체마다 옮겨 무늬가 겹치지 않게 한다.
  const vLocalPos = varying(positionGeometry.mul(aOffset.w).add(aOffset.xyz.mul(0.37)), 'vShapeLocalPos');
  const vLocalNormal = varying(normalGeometry, 'vShapeLocalNormal');

  const material = new MeshBasicNodeMaterial();
  material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  material.fragmentNode = Fn(() => {
    const n = normalize(vNormal);
    const toCamera = frame.cameraPos.sub(vWorld);
    const dist = toCamera.length();
    const color = look.shade({
      id: vMaterial.add(0.5).toInt(),
      cluster: vColor,
      n,
      v: toCamera.div(dist),
      worldPos: vWorld,
      localPos: vLocalPos,
      localNormal: vLocalNormal,
    });
    return frame.finish(color, dist);
  })();
  return material;
}
