import { TextureUsage, type GpuContext, type GpuTexture } from '../../../../lib/gpu';
import { PostProgram, type ScreenPass } from '../../../../lib/render';
import { GpuOwned } from '../../../../lib/shading/post/gpu/owned';
import { CAMCORDER, hudTextRects, hudUnit, recDotOn } from '../../objects/camcorder';
import { ATLAS_RECTS, ATLAS_SIZE, TEXT_ORDER } from '../hudAtlas';

/** 글자 아틀라스 (그림 캔버스와 다시 쓸 때마다 오르는 번호). 없으면 글자 없이 도형만 그린다 (DOM 없는 곳) */
export interface HudAtlasSource {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly version: number;
  update(recordTime: number): boolean;
}

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/** HUD의 흰 도형들 (three 길 `hudShapes`를 펼친 식): 화면 모서리 테, 가운데 조준, 노출 눈금과 표시, 배터리 */
const HUD_SHAPES = (() => {
  const lines: string[] = [];
  const add = (expr: string) => lines.push(`  s = max(s, ${expr});`);
  for (const [origin, dir] of [
    ['vec2f(m, size.y - m)', 'vec2f(1.0, -1.0)'],
    ['vec2f(size.x - m, size.y - m)', 'vec2f(-1.0, -1.0)'],
    ['vec2f(m, m)', 'vec2f(1.0, 1.0)'],
    ['vec2f(size.x - m, m)', 'vec2f(-1.0, 1.0)'],
  ]) {
    add(`hudCorner(q, ${origin}, ${dir}, vec2f(90.0, 60.0), 3.0)`);
  }
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 === 0 ? -1 : 1;
    const sy = i < 2 ? -1 : 1;
    add(`hudCorner(q, c + vec2f(${f(sx * 34)}, ${f(sy * 26)}), vec2f(${f(-sx)}, ${f(-sy)}), vec2f(14.0, 14.0), 2.0)`);
  }
  add('hudRect(q, c - vec2f(8.0, 1.0), c + vec2f(8.0, 1.0))');
  add('hudRect(q, c - vec2f(1.0, 8.0), c + vec2f(1.0, 8.0))');
  add('hudRect(q, vec2f(x0, c.y - 80.0), vec2f(x0 + 2.0, c.y + 80.0))');
  for (let i = 0; i <= 16; i++) {
    const len = i % 4 === 0 ? 16 : 9;
    add(`hudRect(q, vec2f(x0, c.y - 80.0 + ${f(i * 10)} - 1.0), vec2f(x0 + ${f(len)}, c.y - 80.0 + ${f(i * 10)} + 1.0))`);
  }
  add('tri');
  add('hudRect(q, b, b + bs) * (1.0 - hudRect(q, b + 2.5, b + bs - 2.5))');
  add('hudRect(q, b + vec2f(-5.0, 5.0), b + vec2f(0.0, 13.0))');
  for (let k = 1; k < 3; k++) add(`hudRect(q, b + vec2f(${f(5 + k * 11)}, 4.5), b + vec2f(${f(5 + k * 11)}, 4.5) + vec2f(8.5, 9.0))`);
  return lines.join('\n');
})();

const TEXT_READS = TEXT_ORDER.map(
  (_, i) => `  {
    let r = params.text${i};
    let t = (p - r.xy) / r.zw;
    if (t.x >= 0.0 && t.y >= 0.0 && t.x <= 1.0 && t.y <= 1.0) {
      let a = TEXT_ATLAS[${i}];
      let tex = atlasAt(mix(a.xy, a.zw, t));
      hud = over(hud, tex.rgb, tex.a);
    }
  }`,
).join('\n');

const PROGRAM = new PostProgram({
  label: 'meadow camcorder hud',
  textures: [{ name: 'input' }, { name: 'atlas' }],
  params: [
    { name: 'unit', type: 'f32' },
    { name: 'time', type: 'f32' },
    { name: 'recOn', type: 'f32' },
    { name: 'exposure', type: 'f32' },
    { name: 'margin', type: 'f32' },
    { name: 'exposureKick', type: 'f32' },
    ...TEXT_ORDER.map((_, i) => ({ name: `text${i}`, type: 'vec4f' as const })),
  ],
  shader: /* wgsl */ `#import color
const TEXT_ATLAS = array<vec4f, ${TEXT_ORDER.length}>(${ATLAS_RECTS.map((r) => `vec4f(${r.map(f).join(', ')})`).join(', ')});

/// 미리 곱한 색 s(rgb, a) 위에 c를 a만큼 덮는다
fn over(s: vec4f, c: vec3f, a: f32) -> vec4f {
  return vec4f(c * a + s.rgb * (1.0 - a), a + s.a * (1.0 - a));
}

/// 축에 나란한 사각형의 덮임 (가장자리 1픽셀을 부드럽게)
fn hudRect(q: vec2f, lo: vec2f, hi: vec2f) -> f32 {
  let d = max(lo - q, q - hi);
  return clamp(0.5 - max(d.x, d.y) * params.unit, 0.0, 1.0);
}

/// origin에서 dir 쪽으로 뻗은 ㄱ자 모서리
fn hudCorner(q: vec2f, origin: vec2f, dir: vec2f, arm: vec2f, width: f32) -> f32 {
  let local = (q - origin) * dir;
  return max(hudRect(local, vec2f(0.0), vec2f(arm.x, width)), hudRect(local, vec2f(0.0), vec2f(width, arm.y)));
}

fn hudShapes(q: vec2f, size: vec2f) -> f32 {
  let m = params.margin;
  let c = size * 0.5;
  let x0 = m + 4.0;
  let ym = c.y + clamp(params.exposure * params.exposureKick + sin(params.time * 0.7) * 6.0 + 0.0, -78.0, 78.0);
  let tx = q.x - (x0 + 22.0);
  let tri = clamp((tx * 0.6 - abs(q.y - ym)) * params.unit + 0.5, 0.0, 1.0) * hudRect(q, vec2f(x0 + 22.0, ym - 8.0), vec2f(x0 + 31.0, ym + 8.0));
  let b = vec2f(m + 27.0, m + 24.0);
  let bs = vec2f(40.0, 18.0);
  var s = 0.0;
${HUD_SHAPES}
  return s;
}

@fragment
fn fs(input: PostIn) -> @location(0) vec4f {
  let unit = params.unit;
  let p = postCoord(input);
  let q = p / unit;
  let size = params.resolution / unit;
  var hud = vec4f(0.0);
  hud = over(hud, vec3f(0.0), hudShapes(q - vec2f(1.5, -1.5), size) * 0.4);
  hud = over(hud, vec3f(0.96), hudShapes(q, size));
${TEXT_READS}
  let rec = params.text1;
  let dotCenter = vec2f(rec.x - unit * 12.0, rec.y + rec.w * 0.5);
  let dotCover = clamp(unit * 9.0 - length(p - dotCenter) + 0.5, 0.0, 1.0);
  let dotShadow = clamp(unit * 9.0 - length(p - dotCenter - vec2f(1.5, -1.5) * unit) + 0.5, 0.0, 1.0);
  hud = over(hud, vec3f(0.0), dotShadow * 0.4 * params.recOn);
  hud = over(hud, vec3f(0.92, 0.07, 0.05), dotCover * params.recOn);

  // 미리 곱한 sRGB 색을 선형으로 바꿔 다시 미리 곱하고 장면 위에 덮는다 (three 길: 선형 프레임 버퍼에서 섞는다)
  let straight = hud.rgb / max(hud.a, 1e-5);
  let scene = inputAt(postUv(input));
  return postOutput(vec4f(srgbToLinear(straight) * hud.a + scene.rgb * (1.0 - hud.a), scene.a));
}
`,
});

/** 캠코더 HUD 모듈 (gpu판) */
export interface CamcorderHudPass extends ScreenPass {
  /** 이번 프레임의 녹화 시간(초, 씬 시간)과 노출 눈금을 튀게 하는 밝기 (번개) */
  set(recordTime: number, exposure: number): void;
}

/**
 * 옛 캠코더 뷰파인더 HUD의 gpu판 (docs/content/meadow.md "두 그리기 길", three 길 `CamcorderLayer`). three 길은 스크린 패스 뒤에 화면을 덮는
 * 층(`overlay`)으로 그리고, gpu 길은 체인 맨 끝의 덧입히기 모듈(`display`)로 앞 결과를 읽어 그 위에 덮는다. 식은 TSL판 `shaders/camcorder.ts`와 같다.
 * 글자 아틀라스는 녹화 시간이 바뀔 때만 다시 올린다.
 */
export function createCamcorderHud(atlas: HudAtlasSource | null): CamcorderHudPass {
  let recordTime = 0;
  let exposure = 0;
  let uploaded = -1;
  const texture = new GpuOwned<GpuTexture>((gpu: GpuContext) => {
    uploaded = -1;
    const t = gpu.texture({
      width: ATLAS_SIZE[0],
      height: ATLAS_SIZE[1],
      format: 'rgba8unorm',
      usage: TextureUsage.TEXTURE_BINDING | TextureUsage.COPY_DST | TextureUsage.RENDER_ATTACHMENT,
      label: 'meadow hud atlas',
    });
    if (!atlas) t.write(new Uint8Array(ATLAS_SIZE[0] * ATLAS_SIZE[1] * 4), ATLAS_SIZE[0] * 4);
    return t;
  });
  return {
    gpuPass: true,
    name: 'camcorderHud',
    kind: 'display',
    enabled: true,
    set(time, kick) {
      recordTime = time;
      exposure = kick;
      atlas?.update(time);
    },
    record(ctx, io) {
      const t = texture.get(ctx.gpu);
      if (atlas && uploaded !== atlas.version) {
        t.writeImage(atlas.canvas);
        uploaded = atlas.version;
      }
      const [width, height] = ctx.size;
      const unit = hudUnit(width, height);
      const rects = hudTextRects(width / unit, height / unit);
      const values: Record<string, number | number[]> = {
        unit,
        time: recordTime,
        recOn: recDotOn(recordTime) ? 1 : 0,
        exposure,
        margin: CAMCORDER.margin,
        exposureKick: CAMCORDER.exposureKick,
      };
      TEXT_ORDER.forEach((name, i) => {
        const [x, y, w, h] = rects[name];
        values[`text${i}`] = [x * unit, y * unit, w * unit, h * unit];
      });
      ctx.post.draw(ctx.graph, { program: PROGRAM, output: io.output, size: ctx.size, textures: { input: io.input, atlas: t }, values });
    },
    dispose() {
      texture.release();
    },
  };
}
