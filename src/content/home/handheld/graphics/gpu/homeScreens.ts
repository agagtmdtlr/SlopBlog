import { planeGeometry } from '../../../../../lib/geometry';
import type { MaterialType } from '../../../../../lib/render';
import { Material, Mesh } from '../../../../../lib/scene';
import { ImageTexture } from '../../../../../lib/texture';
import { newCanvas } from '../../../canvasArt';
import { homeUnlitMaterial } from '../../look/homeUnlit';
import { MONITOR } from '../../look/monitor';
import { SCREEN_SAMPLE, averageLinearColor } from '../../look/screenColor';
import { drawPlayButton } from '../../playButton';
import { TUNED } from '../../tuning';

export const HOME_CRT_MATERIAL = 'home.crt';

/**
 * 모니터 화면 CRT 느낌 (three 길 `shaders/crt.ts`의 TSL판과 같은 식): 주사선·세로 RGB 무늬·가장자리 어둡게·번지는 빛·유리 광택,
 * 바꿀 때 가운데 가로줄로 접혔다 펴지는 번쩍임. three 길은 640×480 렌더 타깃에 그린 뒤 화면 유리에 입히고, gpu 길은 화면 유리에 바로 그린다
 * (세로 RGB 무늬는 화면 그림 픽셀 칸으로 잰다). 유리 메시 uv는 glTF 그대로 v가 아래로 가므로 위로 뒤집어 읽는다. 톤 매핑 없이 낸다.
 */
export const HOME_CRT_TYPE: MaterialType = {
  name: HOME_CRT_MATERIAL,
  params: [
    /** 화면 그림 픽셀 크기 (번지는 빛 탭 간격, RGB 무늬 칸) */
    { name: 'size', type: 'vec2f', default: [640, 480] },
    { name: 'time', type: 'f32', default: 0 },
    /** 바꾸기 진행 (0 접힘 → 1 다 펴짐) */
    { name: 'unfold', type: 'f32', default: 1 },
  ],
  textures: [{ name: 'map' }],
  vertex: ['position'],
  optionalVertex: ['uv'],
  state: { castShadow: false },
  shader: /* wgsl */ `struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs(v: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.clip = frame.viewProjection * modelMatrix(v) * vec4f(v.position, 1.0);
  let uv = vertexUv(v);
  out.uv = vec2f(uv.x, 1.0 - uv.y);
  return out;
}

fn screenAt(uv: vec2f) -> vec3f {
  return textureSampleLevel(mapTexture, mapSampler, uv, 0.0).rgb;
}

@fragment
fn fs(input: VertexOut) -> @location(0) vec4f {
  let vUv = input.uv;
  let open = smoothstep(0.0, 0.6, material.unfold);
  let halfHeight = mix(0.004, 0.5, open);
  var uv = vUv;
  let folded = abs(uv.y - 0.5) > halfHeight;
  uv.y = 0.5 + (uv.y - 0.5) * 0.5 / halfHeight;
  let texel = vec2f(1.0) / material.size;
  var color = screenAt(uv);
  // 번지는 빛: 둘레 네 점의 밝은 부분만 조금 더한다
  let glow = screenAt(uv + vec2f(texel.x * 2.0, 0.0)) + screenAt(uv - vec2f(texel.x * 2.0, 0.0)) + screenAt(uv + vec2f(0.0, texel.y * 2.0)) + screenAt(uv - vec2f(0.0, texel.y * 2.0));
  color += max(glow * 0.25 - 0.55, vec3f(0.0)) * 0.6;
  // 주사선 (240줄)과 세로 RGB 무늬 (화면 그림 픽셀 칸마다)
  let line = 0.78 + sin(uv.y * 240.0 * 6.2831853) * 0.22;
  let column = floor(vUv.x * material.size.x) % 3.0;
  let dim = 0.82;
  let mask = vec3f(select(dim, 1.0, column == 0.0), select(dim, 1.0, column == 1.0), select(dim, 1.0, column == 2.0));
  color *= line * mask * 1.15;
  // 가장자리 어둡게
  let edge = vUv * (vec2f(1.0) - vUv);
  color *= pow(clamp(edge.x * edge.y * 18.0, 0.0, 1.0), 0.3);
  // 아주 옅은 깜빡임
  color *= 0.985 + sin(material.time * 60.0) * 0.015;
  // 볼록한 유리에 방이 비친 옅은 사선 광택과 위쪽 가장자리 반사
  let band = dot(vUv - vec2f(0.18, 0.86), normalize(vec2f(1.0, -0.8)));
  color += vec3f(0.55, 0.62, 0.8) * (exp(band * band * -60.0) * 0.035 + smoothstep(0.86, 1.0, vUv.y) * 0.025);
  // 펴질 때 번쩍임
  color += vec3f(0.6, 0.65, 0.7) * (1.0 - smoothstep(0.4, 1.0, material.unfold)) * step(0.001, material.unfold);
  return vec4f(outputFromLinear(select(color, vec3f(0.0), folded)), 1.0);
}
`,
};

/** 화면에 띄울 것 (three 길 `MonitorSource`와 같다): 그림·영상·캔버스, 직접 그리는 작은 픽셀 그림(로파이), 없으면 빈 화면 */
export type ScreenSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | { readonly canvas: HTMLCanvasElement; average(): readonly [number, number, number] } | null;

const isPixels = (source: ScreenSource): source is { readonly canvas: HTMLCanvasElement; average(): readonly [number, number, number] } =>
  source !== null && 'average' in source && 'canvas' in source;

/** 미리 보기를 바꿀 때 번쩍이며 넘어가는 시간 (초, three 길 `deskMonitor.ts`와 같다) */
const SWITCH_SECONDS = 0.35;

/**
 * 모니터 한 대의 화면 (three 길 `deskMonitor.ts`의 `createScreen`·`createGlow` 짝): 화면 그림(4:3로 가운데를 잘라 그린 캔버스, 픽셀 그림은 그 캔버스 그대로)을
 * CRT 재질로 유리에 입히고, 화면 평균색(화면 빛의 색)을 재고, 화면 앞 책상에 번지는 빛 판을 단다.
 */
export class MonitorScreen {
  /** 유리에 입힐 CRT 재질 */
  readonly material: Material;
  /** 화면 앞 책상의 빛 번짐 판 (모니터 노드에 단다) */
  readonly glow: Mesh;
  /** 지금 화면 그림의 평균색 (선형) */
  readonly average: [number, number, number] = [0.3, 0.4, 0.6];
  private readonly canvas: HTMLCanvasElement;
  private readonly image: ImageTexture;
  private pixels: ImageTexture | null = null;
  private current: ScreenSource = null;
  private playButton = false;
  private switchStart = -1;
  private readonly glowMaterial: Material;
  /** 빛 번짐 판 색 (재질 묶음이 프레임마다 이 값을 읽는다) */
  private readonly glowColor: { value: number[] };
  private glowStrength = Number.NaN;

  constructor() {
    const [width, height] = MONITOR.targetSize;
    this.canvas = newCanvas(width, height);
    this.image = new ImageTexture(this.canvas, { label: 'crt screen' });
    this.material = new Material(HOME_CRT_MATERIAL, { size: [width, height] }, 'crt screen').setTexture('map', this.image);
    const glow = monitorGlow();
    this.glow = glow.mesh;
    this.glowMaterial = glow.material;
    this.glowColor = glow.color;
    this.paint();
  }

  /** 띄울 것을 바꾼다. 바꿀 때 잠깐 화면이 번쩍인다 */
  show(source: ScreenSource): void {
    this.current = source;
    this.paint();
    this.switchStart = Number.NaN;
  }

  /** 화면 오른쪽 아래 플레이 버튼을 그린다 (주인공 모니터만, 미리 보기가 없으면 그리지 않는다) */
  /** 플레이 버튼이 보여 누를 수 있는지 (미리 보기가 있고 픽셀 그림이 아닐 때, three 길 `playButtonShown`) */
  playButtonShown(): boolean {
    return this.playButton && this.current !== null && !isPixels(this.current);
  }

  setPlayButton(on: boolean): void {
    if (this.playButton === on) return;
    this.playButton = on;
    this.paint();
  }

  /** 영상·캔버스 미리 보기의 새 장면을 읽어 다시 그린다 (픽셀 그림은 텍스처만 다시 올린다) */
  frameChanged(): void {
    this.paint();
  }

  /** 프레임마다 (초): 번쩍임·깜빡임 시계, 빛 번짐 색. 바꾸는 중이면 true */
  update(seconds: number): boolean {
    if (Number.isNaN(this.switchStart)) this.switchStart = seconds;
    const switching = this.switchStart >= 0 && seconds - this.switchStart < SWITCH_SECONDS;
    this.material.set('unfold', switching ? (seconds - this.switchStart) / SWITCH_SECONDS : 1).set('time', seconds % 1000);
    if (TUNED.screenLight.deskGlow !== this.glowStrength) this.tintGlow();
    return switching;
  }

  private paint(): void {
    const source = this.current;
    if (isPixels(source)) {
      if (this.pixels?.image !== source.canvas) this.pixels = new ImageTexture(source.canvas, { pixelated: true, label: 'crt pixels' });
      this.pixels.needsUpdate();
      this.material.setTexture('map', this.pixels);
      this.setAverage(source.average());
      return;
    }
    this.material.setTexture('map', this.image);
    const { width, height } = this.canvas;
    const context = this.canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#050607';
      context.fillRect(0, 0, width, height);
      if (source) {
        const sw = source instanceof HTMLVideoElement ? source.videoWidth : source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
        const sh = source instanceof HTMLVideoElement ? source.videoHeight : source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
        if (sw && sh) {
          const scale = Math.max(width / sw, height / sh);
          const w = sw * scale;
          const h = sh * scale;
          context.imageSmoothingEnabled = !(source instanceof HTMLCanvasElement);
          context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
          context.imageSmoothingEnabled = true;
        }
        if (this.playButton) drawPlayButton(context, width, height);
      }
    }
    this.image.needsUpdate();
    this.measure();
  }

  /** 평균색: 작은 캔버스로 줄여 그린 뒤 픽셀마다 선형으로 풀어 평균한다 (다른 출처 그림이라 읽을 수 없으면 그대로 둔다) */
  private measure(): void {
    const sample = newCanvas(SCREEN_SAMPLE.width, SCREEN_SAMPLE.height);
    const tiny = sample.getContext('2d', { willReadFrequently: true });
    if (!tiny) return;
    tiny.drawImage(this.canvas, 0, 0, sample.width, sample.height);
    try {
      this.setAverage(averageLinearColor(tiny.getImageData(0, 0, sample.width, sample.height).data));
    } catch {
      // 다른 출처 그림
    }
  }

  private setAverage([r, g, b]: readonly [number, number, number]): void {
    this.average[0] = r;
    this.average[1] = g;
    this.average[2] = b;
    this.tintGlow();
  }

  private tintGlow(): void {
    const { base } = MONITOR.glow;
    const k = (this.glowStrength = TUNED.screenLight.deskGlow);
    for (let c = 0; c < 3; c++) this.glowColor.value[c] = base[c] + this.average[c] * k;
    this.glowMaterial.set('color', [this.glowColor.value[0], this.glowColor.value[1], this.glowColor.value[2]]);
  }
}

/** 화면 앞 책상에 번지는 빛 자국 (three 길 `createGlow`): 모니터 앞에서 밝고 멀어질수록 사라지는 더하기 판 (모니터 노드 좌표, 책상 면 바로 위) */
function monitorGlow(): { mesh: Mesh; material: Material; color: { value: number[] } } {
  const { width, depth } = MONITOR.glow;
  const canvas = newCanvas(128);
  const g = canvas.getContext('2d');
  if (g) {
    g.scale(1, 2);
    const gradient = g.createRadialGradient(64, 0, 0, 64, 0, 62);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(0.65, 'rgba(255,255,255,0.15)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 64);
  }
  const color = { value: [...MONITOR.glow.base] };
  const material = homeUnlitMaterial({
    color,
    map: new ImageTexture(canvas, { colorSpace: 'linear' }),
    transparent: true,
    blending: 'additive',
    depthWrite: false,
    toneMapped: false,
    label: 'monitor glow',
  });
  const mesh = new Mesh(planeGeometry({ width, height: depth }), material, 'monitor-glow');
  mesh.castShadow = false;
  // 편집기에서 고르지 않는다 (three 길 `deskMonitor.ts`와 같다)
  mesh.userData.pickable = false;
  mesh.setPosition(0, -0.3 - depth / 2, 0.05);
  return { mesh, material, color };
}
