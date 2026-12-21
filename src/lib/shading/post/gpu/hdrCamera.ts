import { TextureUsage, type GpuContext, type GpuTexture } from '../../../gpu';
import { PostProgram, type PostDrawResult, type ScreenPass, type TextureHandle } from '../../../render';
import { METER_SIZE, type HdrCameraValues } from '../passes/hdrCamera/params';
import { GpuOwned } from './owned';

/** 한 프레임 적응에 넣는 시간의 위 끝 (초). 탭을 오래 떠났다 와도 한 번에 튀지 않게 한다 */
const MAX_STEP = 0.25;

/** 1. 측광: 입력(톤 매핑 전 선형 밝기)을 64 × 64로 줄이며 칸마다 16점의 log2 휘도 평균에 가운데 무게를 곱해 둔다 (R 무게 곱한 값, G 무게) */
const METER = new PostProgram({
  label: 'hdrCamera.meter',
  textures: [{ name: 'input' }],
  params: [{ name: 'centerWeight', type: 'f32' }],
  shader: /* wgsl */ `#import color

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let cell = 1.0 / ${METER_SIZE}.0;
  var sum = 0.0;
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let offset = vec2f((f32(i) + 0.5) / 4.0 - 0.5, (f32(j) + 0.5) / 4.0 - 0.5) * cell;
      let y = luminance(inputAt(uv + offset).rgb);
      sum += log2(clamp(y, 1e-6, 65000.0));
    }
  }
  let d = uv - 0.5;
  let weight = (exp(dot(d, d) * -8.0) - 1.0) * params.centerWeight + 1.0;
  return vec4f(sum / 16.0 * weight, weight, 0.0, 1.0);
}`,
});

/** 2. 줄이기: 쌍선형 4탭이 4 × 4를 평균한다 (64 → 16 → 4 → 1) */
const REDUCE = new PostProgram({
  label: 'hdrCamera.reduce',
  textures: [{ name: 'input' }],
  params: [{ name: 'sourceTexel', type: 'vec2f' }],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let o = params.sourceTexel;
  let s = (inputAt(uv + vec2f(-o.x, -o.y)).rg + inputAt(uv + vec2f(o.x, -o.y)).rg + inputAt(uv + vec2f(-o.x, o.y)).rg + inputAt(uv + vec2f(o.x, o.y)).rg) * 0.25;
  return vec4f(s, 0.0, 1.0);
}`,
});

/** 3. 적응: 1 × 1 두 장을 번갈아 써서 지난 값에서 잰 값으로 시간만큼 지수적으로 옮긴다 */
const ADAPT = new PostProgram({
  label: 'hdrCamera.adapt',
  textures: [{ name: 'input' }, { name: 'previous' }],
  params: [
    { name: 'ev', type: 'vec2f' },
    { name: 'reset', type: 'f32' },
    { name: 'dt', type: 'f32' },
    { name: 'brighten', type: 'f32' },
    { name: 'darken', type: 'f32' },
  ],
  shader: /* wgsl */ `@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let m = inputNearest(vec2f(0.5)).rg;
  let measured = clamp(m.x / max(m.y, 1e-6), params.ev.x, params.ev.y);
  let last = previousNearest(vec2f(0.5)).r;
  let rate = select(params.brighten, params.darken, measured > last);
  let next = last + (measured - last) * (1.0 - exp(-(params.dt * rate)));
  return vec4f(select(next, measured, params.reset > 0.5), 0.0, 0.0, 1.0);
}`,
});

/** 4. 화면: 입력 × 노출 × 렌즈 주변 감광 → AgX(또는 ACES) → 채도. 알파는 입력 것 그대로 */
const FINISH = new PostProgram({
  label: 'hdrCamera.finish',
  textures: [{ name: 'input' }, { name: 'adapted' }],
  params: [
    { name: 'ev', type: 'vec2f' },
    { name: 'autoOn', type: 'f32' },
    { name: 'key', type: 'f32' },
    { name: 'compensation', type: 'f32' },
    { name: 'agx', type: 'f32' },
    { name: 'saturation', type: 'f32' },
    { name: 'contrast', type: 'f32' },
    { name: 'vignette', type: 'f32' },
    { name: 'tanHalfFov', type: 'f32' },
    { name: 'aspect', type: 'f32' },
  ],
  shader: /* wgsl */ `#import color

@fragment
fn fs(p: PostIn) -> @location(0) vec4f {
  let uv = postUv(p);
  let scene = inputAt(uv);
  let ev = clamp(adaptedNearest(vec2f(0.5)).r, params.ev.x, params.ev.y);
  let exposure = select(1.0, params.key * exp2(-ev), params.autoOn > 0.5) * params.compensation;
  // 코사인 4제곱 법칙: 화면 가운데에서 벗어난 각의 탄젠트 제곱 t2로 1/(1+t2)^2
  let d = (uv - 0.5) * 2.0 * vec2f(params.aspect, 1.0);
  let t2 = dot(d, d) * (params.tanHalfFov * params.tanHalfFov);
  let cos4 = 1.0 / ((t2 + 1.0) * (t2 + 1.0));
  let falloff = (cos4 - 1.0) * params.vignette + 1.0;
  let color = min(scene.rgb * (exposure * falloff), vec3f(65000.0));
  let mapped = select(clamp(adjustSaturation(acesFilm(color), params.saturation), vec3f(0.0), vec3f(1.0)), agxFilm(color, params.saturation, params.contrast), params.agx > 0.5);
  return postOutput(vec4f(mapped, scene.a));
}`,
});

/** HDR 카메라 모듈 (gpu판). 적응은 실제 시계를 따른다 (`ScreenPassList.tick`의 `clock`) */
export interface HdrCameraGpuPass extends ScreenPass {
  setClock(seconds: number): void;
}

/** 적응 값 1 × 1 두 장 (번갈아 쓴다. 프레임 사이에 남아야 해서 그래프 임시 타깃이 아니라 모듈이 지킨다) */
function adaptTextures(gpu: GpuContext): { textures: GpuTexture[]; destroy(): void } {
  const make = (i: number) => gpu.texture({ width: 1, height: 1, format: 'rgba16float', usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.TEXTURE_BINDING, label: `hdrCamera adapt ${i}` });
  const textures = [make(0), make(1)];
  return { textures, destroy: () => textures.forEach((t) => t.destroy()) };
}

/**
 * HDR 카메라 모듈의 gpu판 (식은 TSL판 `node/passes/hdrCamera.ts`, CPU 함수 `passes/hdrCamera/params.ts`와 같다).
 * 측광·줄이기는 아주 작은 그림이라 비용은 거의 화면 한 장(4)이다. 자동 노출을 끄면 1~3을 건너뛴다.
 */
export function createHdrCameraGpu(values: HdrCameraValues): HdrCameraGpuPass {
  const adapt = new GpuOwned(adaptTextures);
  let clock: number | null = null;
  let step = 0;
  let current = 0;
  let wasAuto = false;
  /** 장치가 바뀌면 적응 값을 처음부터 잰다 */
  let adaptFor: GpuContext | null = null;
  /** 지난 적응 그리기. 파이프라인이 준비되지 않아 그리지 못했으면 다음 프레임은 처음처럼 잰다 */
  let lastAdapt: PostDrawResult | null = null;
  return {
    gpuPass: true,
    name: 'hdrCamera',
    kind: 'linear',
    needsHdr: true,
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      if (clock !== null) step = Math.min(MAX_STEP, Math.max(0, seconds - clock));
      clock = seconds;
    },
    record(ctx, io) {
      const { graph, post } = ctx;
      const ev = [values.minEv, Math.max(values.minEv, values.maxEv)];
      const pair = adapt.get(ctx.gpu).textures;
      if (adaptFor !== ctx.gpu) {
        adaptFor = ctx.gpu;
        wasAuto = false;
      }
      let adapted: TextureHandle | null = null;
      if (values.auto) {
        const meter = graph.createTexture({ label: 'hdrCamera meter', format: 'rgba16float', size: { width: METER_SIZE, height: METER_SIZE } });
        post.draw(graph, { program: METER, output: meter, size: [METER_SIZE, METER_SIZE], textures: { input: io.input }, values: { centerWeight: values.centerWeight } });
        let source: TextureHandle = meter;
        let size = METER_SIZE;
        for (const next of [METER_SIZE / 4, METER_SIZE / 16, 1]) {
          const target = graph.createTexture({ label: `hdrCamera reduce ${next}`, format: 'rgba16float', size: { width: next, height: next } });
          post.draw(graph, { program: REDUCE, output: target, size: [next, next], textures: { input: source }, values: { sourceTexel: [1 / size, 1 / size] } });
          source = target;
          size = next;
        }
        const previous = pair[current];
        current = 1 - current;
        const output = graph.importTexture(pair[current], 'hdrCamera adapt');
        lastAdapt = post.draw(graph, {
          program: ADAPT,
          output,
          size: [1, 1],
          textures: { input: source, previous },
          values: { ev, reset: wasAuto && lastAdapt?.ran !== false ? 0 : 1, dt: step, brighten: values.brightenSpeed, darken: values.darkenSpeed },
        });
        adapted = output;
      }
      wasAuto = values.auto;
      step = 0;
      post.draw(graph, {
        program: FINISH,
        output: io.output,
        size: ctx.size,
        // 적응 패스가 쓴 자원으로 읽어 그래프가 차례를 맞춘다 (자동 노출을 끄면 지난 값 그대로)
        textures: { input: io.input, adapted: adapted ?? graph.importTexture(pair[current], 'hdrCamera adapted') },
        values: {
          ev,
          autoOn: values.auto ? 1 : 0,
          key: values.key,
          compensation: 2 ** values.compensation,
          agx: values.mapping === 'aces' ? 0 : 1,
          saturation: values.saturation,
          contrast: values.contrast,
          vignette: values.vignette,
          tanHalfFov: Math.tan(ctx.camera.fovY / 2),
          aspect: ctx.size[0] / Math.max(1, ctx.size[1]),
        },
      });
    },
    dispose() {
      adapt.release();
    },
  };
}
