import type { GpuTexture } from '../../../gpu';
import { Matrix4, type Vec3 } from '../../../math';
import { PostProgram, type ScreenPass, type TextureHandle } from '../../../render';
import type { Node } from '../../../scene';
import type { LightShaftsValues } from '../passes/lightShafts/params';

/** 빛줄기가 생기는 공간과 빛 (콘텐츠가 넣는다. TSL판 `LightShaftsNodeSource`와 같다) */
export interface LightShaftsGpuSource {
  /** 빛 상자 노드 (월드 행렬). 상자 좌표의 `min`~`max`가 빛 공간이다 */
  readonly box: Node;
  readonly min: Vec3;
  readonly max: Vec3;
  /**
   * 빛 가림 그림(빨강 채널이 빛)과 월드 → 그림 좌표(xy) 행렬. 그림은 이번 프레임 그래프의 자원(콘텐츠 패스가 그린 것)이거나 지키는 텍스처다.
   * 좌표는 TSL판처럼 읽을 때 뒤집는다
   */
  readonly mask: { readonly texture: () => TextureHandle | GpuTexture; readonly matrix: Matrix4 };
  /** 빛 색 (선형 RGB). `density`를 곱한다 */
  readonly color: readonly [number, number, number];
}

const LIGHT = new PostProgram({
  label: 'lightShafts.light',
  textures: [{ name: 'depth', sample: 'unfilterable' }, { name: 'mask' }],
  params: [
    { name: 'projectionInverse', type: 'mat4x4f' },
    { name: 'cameraWorld', type: 'mat4x4f' },
    { name: 'toBox', type: 'mat4x4f' },
    { name: 'maskFromBox', type: 'mat4x4f' },
    { name: 'boxMin', type: 'vec3f' },
    { name: 'edgeFade', type: 'f32' },
    { name: 'boxMax', type: 'vec3f' },
    { name: 'floorBoost', type: 'f32' },
    { name: 'color', type: 'vec3f' },
    { name: 'near', type: 'f32' },
    { name: 'far', type: 'f32' },
  ],
  defines: { STEPS: 40 },
  shader: /* wgsl */ `fn viewDistance(uv: vec2f) -> f32 {
  let d = depthAt(uv).r;
  return params.near * params.far / (params.far - d * (params.far - params.near));
}

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let view = params.projectionInverse * vec4f(uv * 2.0 - 1.0, 1.0, 1.0);
  let dirView = normalize(view.xyz / view.w);
  // 장면 깊이(시선 축 거리)를 시선 길이로 바꾼다
  let sceneLength = viewDistance(uv) / -dirView.z;

  let origin = (params.toBox * vec4f((params.cameraWorld * vec4f(0.0, 0.0, 0.0, 1.0)).xyz, 1.0)).xyz;
  let dir = (params.toBox * vec4f((params.cameraWorld * vec4f(dirView, 0.0)).xyz, 0.0)).xyz;
  let inv = vec3f(1.0) / dir;
  let t0 = (params.boxMin - origin) * inv;
  let t1 = (params.boxMax - origin) * inv;
  let tMin = min(t0, t1);
  let tMax = max(t0, t1);
  let enter = max(max(max(tMin.x, tMin.y), tMin.z), 0.0);
  let exit = min(min(min(tMax.x, tMax.y), tMax.z), sceneLength);

  var out = vec4f(0.0);
  if (exit > enter) {
    let stepLength = (exit - enter) / f32(STEPS);
    // 걸음 시작을 픽셀마다 어긋나게 해 띠 무늬 대신 고운 잡음이 지게 한다 (interleaved gradient noise)
    let jitter = fract(fract(dot(postCoord(p), vec2f(0.06711056, 0.00583715))) * 52.9829189);
    let t = enter + stepLength * jitter;
    let boxSize = params.boxMax - params.boxMin;
    var inBox = (origin + dir * t - params.boxMin) / boxSize;
    let inBoxStep = dir * stepLength / boxSize;
    var maskUv = (params.maskFromBox * vec4f(origin + dir * t, 1.0)).xy;
    let maskStep = (params.maskFromBox * vec4f(dir * stepLength, 0.0)).xy;
    var lit = 0.0;
    for (var i = 0; i < STEPS; i++) {
      let edge = min(inBox, vec3f(1.0) - inBox) / params.edgeFade;
      var fade = clamp(min(min(edge.x, edge.y), edge.z), 0.0, 1.0);
      fade *= mix(params.floorBoost, 1.0, inBox.z);
      let inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
      lit += maskAt(clamp(maskUv, vec2f(0.0), vec2f(1.0))).r * inside * fade;
      inBox += inBoxStep;
      maskUv += maskStep;
    }
    out = vec4f(params.color * lit * stepLength, 1.0);
  }
  return out;
}`,
});

const COMPOSITE = new PostProgram({
  label: 'lightShafts.composite',
  textures: [{ name: 'input' }, { name: 'light' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  return postOutput(vec4f(scene.rgb + lightAt(uv).rgb, scene.a));
}`,
});

/**
 * 부피 빛줄기 모듈의 gpu판 (식은 TSL판 `node/passes/lightShafts.ts`와 같다): 메인 패스 깊이를 읽어 작은 Half-float 타깃에 빛 그림을
 * 레이마칭하고 입력 위에 더한다. 걸음 수는 만들 때 한 번 읽는다.
 */
export function createLightShaftsGpu(values: LightShaftsValues, source: LightShaftsGpuSource): ScreenPass {
  const steps = Math.max(1, Math.round(values.steps));
  const maskFromBox = new Matrix4();
  const toBox = new Matrix4();
  const cameraWorld = new Matrix4();
  const projectionInverse = new Matrix4();
  return {
    gpuPass: true,
    name: 'lightShafts',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    record(ctx, io) {
      if (!ctx.depth) throw new Error('lightShafts: 체인이 깊이를 주지 않았습니다');
      const { graph, post, camera } = ctx;
      const width = Math.max(1, Math.round(ctx.size[0] * values.resolution));
      const height = Math.max(1, Math.round(ctx.size[1] * values.resolution));
      const light = graph.createTexture({ label: 'lightShafts light', format: 'rgba16float', size: { width, height } });
      // 장면 밖 노드도 이번 프레임 값으로 (장면 안이면 render 층이 이미 갱신해 그대로다)
      source.box.updateWorld();
      const box = source.box.worldMatrix;
      maskFromBox.multiplyMatrices(source.mask.matrix, box);
      toBox.copy(box).invert();
      cameraWorld.copy(camera.view).invert();
      projectionInverse.copy(camera.projection).invert();
      const k = values.density;
      post.draw(graph, {
        program: LIGHT,
        output: light,
        size: [width, height],
        textures: { depth: ctx.depth, mask: source.mask.texture() },
        defines: { STEPS: steps },
        values: {
          projectionInverse: projectionInverse.elements,
          cameraWorld: cameraWorld.elements,
          toBox: toBox.elements,
          maskFromBox: maskFromBox.elements,
          boxMin: source.min,
          boxMax: source.max,
          edgeFade: values.edgeFade,
          floorBoost: values.floorBoost,
          color: source.color.map((c) => c * k),
          near: camera.near,
          far: camera.far,
        },
      });
      post.draw(graph, { program: COMPOSITE, output: io.output, size: ctx.size, textures: { input: io.input, light } });
    },
    dispose() {},
  };
}
