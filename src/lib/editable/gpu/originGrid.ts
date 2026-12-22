import { Geometry } from '../../geometry';
import type { MaterialType, RenderContext } from '../../render';
import { Material, Mesh, Scene } from '../../scene';
import type { Vec3 } from '../pick';

/**
 * 편집기의 원점 그리드 (docs/tools/editor/panel.md "원점 그리드"): 월드 원점을 지나는 평면에 안내선을 그린다.
 * 콘텐츠 장면을 건드리지 않고 장면 하나를 더한다. 깊이를 검사해 앞의 물체에 가려진다.
 */

/** 평면 위의 두 축: `x`는 월드 X를 평면에 눕힌 것, `z`는 그와 위쪽에 수직인 것 (위쪽이 +Y면 월드 X·Z 그대로) */
export function gridAxes(up: Vec3): { x: Vec3; up: Vec3; z: Vec3 } {
  const length = Math.hypot(...up);
  const n: Vec3 = length > 1e-6 && Number.isFinite(length) ? [up[0] / length, up[1] / length, up[2] / length] : [0, 1, 0];
  // 위쪽이 월드 X와 나란하면 눕힐 수 없어 월드 Y를 눕힌다
  const from: Vec3 = Math.abs(n[0]) > 0.99 ? [0, 1, 0] : [1, 0, 0];
  const along = from[0] * n[0] + from[1] * n[1] + from[2] * n[2];
  const flat: Vec3 = [from[0] - n[0] * along, from[1] - n[1] * along, from[2] - n[2] * along];
  const size = Math.hypot(...flat);
  const x: Vec3 = [flat[0] / size, flat[1] / size, flat[2] / size];
  return { x, up: n, z: [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]] };
}

/**
 * 칸은 1의 10배수(…0.1·1·10…)이고, 화면에서 12px보다 촘촘해지면 다음 배수로 부드럽게 넘어간다.
 * 어두운 화면과 밝은 화면에서 모두 보이게 밝은 선에 어두운 테를 두른다.
 */
export const ORIGIN_GRID: MaterialType = {
  name: 'debug.grid',
  params: [
    { name: 'axisX', type: 'vec3f', default: [1, 0, 0] },
    { name: 'axisZ', type: 'vec3f', default: [0, 0, 1] },
  ],
  vertex: ['position'],
  // 유리처럼 뒷배경을 읽는 반투명 재질보다 늦게 그려지도록 `renderOrder`를 뒤로 둔다 (`OriginGrid`)
  state: { bucket: 'transparent', blend: 'alpha', depthWrite: false, cull: 'none', castShadow: false },
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) plane: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  // 카메라 아래에서 먼 면까지 덮는 판. 평면 좌표는 원점 기준이라 카메라가 움직여도 선은 제자리다
  let eye = vec2f(dot(frame.cameraPosition, material.axisX), dot(frame.cameraPosition, material.axisZ));
  var out: VertexOut;
  out.plane = eye + v.position.xy * frame.far;
  let world = material.axisX * out.plane.x + material.axisZ * out.plane.y;
  // 카메라 쪽으로 0.2% 당긴다: 화면 자리는 그대로이고, 원점 높이의 바닥과 겹쳐도 얼룩지지 않는다
  out.clip = frame.viewProjection * vec4f(mix(world, frame.cameraPosition, 0.002), 1.0);
  return out;
}

// 가장 가까운 선까지의 픽셀 거리 (축마다)
fn gridDistance(plane: vec2f, cell: f32, pixel: vec2f) -> vec2f {
  return abs(fract(plane / cell - 0.5) - 0.5) * cell / pixel;
}

fn gridCover(distance: f32, halfWidth: f32) -> f32 {
  return clamp(halfWidth + 0.5 - distance, 0.0, 1.0);
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let plane = input.plane;
  let dx = dpdx(plane);
  let dy = dpdy(plane);
  let pixel = max(vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y))), vec2f(1e-9));

  let level = log2(max(pixel.x, pixel.y) * 12.0) / log2(10.0);
  let cell = pow(10.0, floor(level));
  let blend = fract(level);
  let fine = gridDistance(plane, cell, pixel);
  let middle = gridDistance(plane, cell * 10.0, pixel);
  let coarse = gridDistance(plane, cell * 100.0, pixel);
  let weights = vec3f(0.22 * (1.0 - blend), mix(0.5, 0.22, blend), 0.5);
  let nearest = vec3f(min(fine.x, fine.y), min(middle.x, middle.y), min(coarse.x, coarse.y));

  var line = 0.0;
  var rim = 0.0;
  for (var i = 0; i < 3; i++) {
    line = max(line, gridCover(nearest[i], 0.5) * weights[i]);
    rim = max(rim, gridCover(nearest[i], 1.5) * weights[i]);
  }
  var color = vec3f(0.92);

  // 원점을 지나는 두 축: X 빨강, Z 파랑
  let axis = abs(plane) / pixel;
  let alongX = gridCover(axis.y, 1.0);
  let alongZ = gridCover(axis.x, 1.0);
  color = mix(color, vec3f(0.35, 0.55, 1.0), alongZ);
  color = mix(color, vec3f(1.0, 0.33, 0.33), alongX);
  line = max(line, max(alongX, alongZ) * 0.9);
  rim = max(rim, max(gridCover(axis.y, 2.0), gridCover(axis.x, 2.0)) * 0.9);

  // 눕혀 보는 곳과 먼 곳은 선이 뭉치므로 흐린다
  let toEye = frame.cameraPosition - (material.axisX * plane.x + material.axisZ * plane.y);
  let distance = max(length(toEye), 1e-6);
  let facing = abs(dot(toEye / distance, cross(material.axisZ, material.axisX)));
  let fade = smoothstep(0.0, 0.1, facing) * (1.0 - smoothstep(0.4, 0.95, distance / frame.far));

  let lineAlpha = line * fade;
  let rimAlpha = rim * 0.45 * fade * (1.0 - lineAlpha);
  let alpha = lineAlpha + rimAlpha;
  if (alpha < 0.003) {
    discard;
  }
  return vec4f(outputFromSrgb(mix(vec3f(0.05), color, lineAlpha / alpha)), alpha);
}
`,
};

/** 그리드 하나. 한 번에 한 창구(`RenderContext`)에만 붙는다 */
export class OriginGrid {
  private readonly scene = new Scene('origin-grid');
  private readonly material = new Material(ORIGIN_GRID.name, {}, 'origin grid');
  private render: RenderContext | null = null;

  constructor() {
    const quad = new Geometry('origin grid');
    quad.setAttribute('position', new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3);
    const mesh = new Mesh(quad, this.material, 'origin-grid');
    // 자리를 셰이더가 정하므로 지오메트리의 경계로 고르지 않는다
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    // 와이어·노멀 보기에서도 그리드로 그린다 (`planSceneDebugDraw`)
    mesh.userData.editorGuide = true;
    this.scene.add(mesh);
  }

  /** 이 창구의 화면에 그린다 (`null`이면 걷는다). `up`은 평면의 위쪽 */
  show(render: RenderContext | null, up: Vec3 = [0, 1, 0]): void {
    if (this.render !== render) this.render?.removeScene(this.scene);
    this.render = render;
    if (!render) return;
    const axes = gridAxes(up);
    this.material.set('axisX', [...axes.x]);
    this.material.set('axisZ', [...axes.z]);
    render.materials.register(ORIGIN_GRID);
    render.addScene(this.scene);
  }
}
