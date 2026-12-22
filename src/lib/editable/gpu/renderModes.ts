import { Geometry, sphereGeometry } from '../../geometry';
import type { DrawOverride, MaterialState, MaterialType, RenderContext } from '../../render';
import { Material, Mesh, Node, Scene, type InstanceSet } from '../../scene';
import { debugLightColor, type DebugLight } from '../debugLight';
import type { RenderMode } from '..';

/**
 * 편집기 렌더 모드의 gpu 길 (docs/tools/editor/renderModes.md, WebGPU 포팅 단계 7). 단계 8d에 지운 three 길과 같은 그림을
 * render 층의 바꿔 그리기(`RenderContext.override`, `DrawOverride`)로 그린다. 장면·재질은 건드리지 않는다.
 *
 * - `lighting`: 공용 PBR이 회색 흙(`DrawOverride.clay`)이 되고, 광원 표시(`DebugLight`: 빛 색 공과 방향 선)를 장면 하나로 더한다
 * - `wireframe`·`normals`: 메시마다 선 재질(`debug.wire`, 변을 `line-list`로)·법선 색 재질(`debug.normals`)로 바꿔 그린다
 *
 * 콘텐츠는 렌더 모드를 바꿀 때 `set`을 부르고, 실제 화면이 아니면 후처리 체인을 비운다 (three 길과 같이 후처리 없이 그린다).
 * three 길과 다른 점: 셰이더가 정점을 옮기는 재질(바람에 흔들리는 풀·잎)은 원래 지오메트리 자리로 그린다.
 */

/** 그리기 하나를 이 모드에서 어떻게 그릴지 (GPU 없이 시험한다) */
export type SceneDebugDraw = 'keep' | 'hide' | 'swap';

/**
 * 그리는 방식을 고른다. 추상화에서 숨는 것(`userData.layoutHidden`)은 와이어·노멀에서도 숨기되 모양을 볼 것(창밖)은 `userData.debugDrawn`으로 그린다.
 * 노멀은 면을 불투명하게 칠하므로 뒤를 봐야 하는 유리(`userData.debugClear`)는 숨긴다. 더하는 빛판, 외곽선 껍데기(`outline`),
 * 정점 단계가 모양을 통째로 짓는 것(인스턴스 버퍼 없이 여럿 그리는 메시, 재질 `userData.debugHide`)도 숨긴다.
 * 편집기의 안내 그림(`userData.editorGuide`, 원점 그리드)은 어느 모드에서나 그대로 그린다.
 */
export function planSceneDebugDraw(node: Node, geometry: Geometry, material: Material, state: MaterialState, mode: RenderMode): SceneDebugDraw {
  if (mode === 'lit' || node.userData.editorGuide) return 'keep';
  const triangles = geometry.topology === 'triangle-list' || geometry.topology === 'triangle-strip';
  if (mode === 'lighting') return geometry.topology === 'point-list' ? 'hide' : 'keep';
  if (!triangles) return 'hide';
  if (node.userData.layoutHidden && !node.userData.debugDrawn) return 'hide';
  if (mode === 'normals' && node.userData.debugClear) return 'hide';
  if (state.blend === 'additive' || material.type === 'outline' || material.userData.debugHide) return 'hide';
  if (node.kind === 'mesh' && (node as Mesh).instanceCount !== 1) return 'hide';
  return 'swap';
}

const cullOf = (material: Material): GPUCullMode => (material.userData.cull as GPUCullMode | undefined) ?? 'back';

/** 법선 색: 월드 면 법선 * 0.5 + 0.5 (뒷면은 뒤집는다). three 길처럼 화면 값으로 낸다 */
export const DEBUG_NORMALS: MaterialType = {
  name: 'debug.normals',
  params: [],
  vertex: ['position'],
  optionalVertex: ['normal'],
  state: (material) => ({ cull: cullOf(material), castShadow: false }),
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.normal = normalMatrix(v) * vertexNormal(v);
  return out;
}

@fragment
fn fs(input: VertexOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let n = normalize(input.normal);
  return vec4f(outputFromSrgb(select(-n, n, front) * 0.5 + 0.5), 1.0);
}
`,
};

/** 선: 카메라를 마주한 면일수록 밝다 (선이 겹쳐도 앞뒤가 읽힌다, three 길과 같은 0.12~0.85) */
export const DEBUG_WIRE: MaterialType = {
  name: 'debug.wire',
  params: [],
  vertex: ['position'],
  optionalVertex: ['normal'],
  state: { cull: 'none', castShadow: false },
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.normal = (frame.view * vec4f(normalMatrix(v) * vertexNormal(v), 0.0)).xyz;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let facing = abs(normalize(input.normal).z);
  return vec4f(outputFromLinear(vec3f(mix(0.12, 0.85, facing))), 1.0);
}
`,
};

/** 광원 표시: 빛 색(선형) × 꼭짓점 색. 선(`userData.overlay`)은 깊이 검사 없이 위에 그린다 */
export const DEBUG_MARKER: MaterialType = {
  name: 'debug.marker',
  params: [{ name: 'color', type: 'vec3f', default: [1, 1, 1] }],
  vertex: ['position'],
  optionalVertex: ['color'],
  state: (material) =>
    material.userData.overlay ? { bucket: 'overlay', blend: 'alpha', depthWrite: false, depthCompare: 'always', castShadow: false, cull: 'none' } : { castShadow: false },
  shader: /* wgsl */ `
struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) color: vec3f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  out.color = material.color * vertexColor(v).rgb;
  return out;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  return vec4f(outputFromLinear(input.color), 1.0);
}
`,
};

export const DEBUG_TYPES: readonly MaterialType[] = [DEBUG_NORMALS, DEBUG_WIRE, DEBUG_MARKER];

/** 콘텐츠가 렌더 모드를 그리는 창구 (gpu 길) */
export class GpuRenderModes {
  private mode: RenderMode = 'lit';
  private readonly normals = new Map<GPUCullMode, Material>();
  private readonly wire = new Material('debug.wire', {}, 'debug wire');
  private readonly markers = new Scene('debug-lights');
  private readonly ball = sphereGeometry({ radius: 1, widthSegments: 16, heightSegments: 12 });
  private readonly balls: Mesh[] = [];
  private readonly rays: Mesh;
  private readonly rayGeometry = new Geometry('debug light rays');
  private readonly override: DrawOverride;

  constructor(private readonly render: RenderContext) {
    for (const type of DEBUG_TYPES) render.materials.register(type);
    this.rayGeometry.topology = 'line-list';
    this.rayGeometry.setAttribute('position', new Float32Array(6), 3);
    this.rayGeometry.setAttribute('color', new Float32Array(6), 3);
    const rayMaterial = new Material('debug.marker', {}, 'debug light rays');
    rayMaterial.userData.overlay = true;
    this.rays = new Mesh(this.rayGeometry, rayMaterial, 'debug-light-rays');
    this.rays.frustumCulled = false;
    this.rays.renderOrder = 1;
    this.markers.add(this.rays);
    const self = this;
    this.override = {
      get clay() {
        return self.mode === 'lighting';
      },
      get lines() {
        return self.mode === 'wireframe';
      },
      material: (node, material, state) => {
        const set = node.kind === 'instances' ? (node as InstanceSet) : null;
        const draw = planSceneDebugDraw(node, set ? set.geometry : (node as Mesh).geometry, material, state, this.mode);
        if (draw === 'hide') return null;
        if (draw === 'keep') return material;
        return this.mode === 'normals' ? this.normalsFor(state.cull) : this.wire;
      },
    };
  }

  get current(): RenderMode {
    return this.mode;
  }

  /** 이 모드로 그린다 (다음 프레임부터). `lights`는 광원 보기에서만 그린다 */
  set(mode: RenderMode, lights: readonly DebugLight[] = []): void {
    this.mode = mode;
    this.render.override = mode === 'lit' ? null : this.override;
    if (mode === 'lighting') {
      this.place(lights);
      this.render.addScene(this.markers);
    } else this.render.removeScene(this.markers);
  }

  /** 광원 보기의 광원 표시를 다시 놓는다 (광원이 움직였을 때) */
  update(lights: readonly DebugLight[]): void {
    if (this.mode === 'lighting') this.place(lights);
  }

  dispose(): void {
    this.set('lit');
  }

  private normalsFor(cull: GPUCullMode): Material {
    let material = this.normals.get(cull);
    if (!material) {
      material = new Material('debug.normals', {}, `debug normals (${cull})`);
      material.userData.cull = cull;
      this.normals.set(cull, material);
    }
    return material;
  }

  private place(lights: readonly DebugLight[]): void {
    const points: number[] = [];
    const colors: number[] = [];
    lights.forEach((light, i) => {
      let mesh = this.balls[i];
      if (!mesh) {
        mesh = new Mesh(this.ball, new Material('debug.marker', {}, 'debug light'), `debug-light-${i}`);
        this.balls.push(mesh);
        this.markers.add(mesh);
      }
      const color = debugLightColor(light.color);
      mesh.material.set('color', color);
      mesh.setPosition(light.position[0], light.position[1], light.position[2]);
      mesh.setScale(light.radius);
      mesh.visible = true;
      if (!light.direction) return;
      const length = light.length ?? light.radius * 8;
      const [x, y, z] = light.position;
      const [dx, dy, dz] = light.direction;
      points.push(x, y, z, x + dx * length, y + dy * length, z + dz * length);
      colors.push(...color, color[0] * 0.3, color[1] * 0.3, color[2] * 0.3);
    });
    for (let i = lights.length; i < this.balls.length; i++) this.balls[i].visible = false;
    this.rays.visible = points.length > 0;
    if (points.length > 0) {
      this.rayGeometry.setAttribute('position', new Float32Array(points), 3);
      this.rayGeometry.setAttribute('color', new Float32Array(colors), 3);
    }
  }
}
