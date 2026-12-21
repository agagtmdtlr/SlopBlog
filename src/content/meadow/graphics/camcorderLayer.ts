import { BufferGeometry, CanvasTexture, Float32BufferAttribute, LinearFilter, Mesh, NoColorSpace, Sphere, Vector2, Vector4 } from 'three';
import type { MeshBasicNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { createCamcorderMaterial, createCamcorderUniforms, TEXT_SLOTS } from '../shaders/camcorder';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { CAMCORDER, hudTextRects, hudUnit, recDotOn } from '../objects/camcorder';
import { ATLAS_RECTS, HudAtlas, TEXT_ORDER } from './hudAtlas';

if (TEXT_ORDER.length !== TEXT_SLOTS) throw new Error('캠코더 글자 칸 수가 셰이더와 다르다');

/**
 * 캠코더 HUD 층. 화면을 덮는 삼각형 하나를 마지막에 그려, 스크린 패스(렌즈 왜곡·젖은 렌즈·필름 룩)를 다 거친 화면 위에
 * 뷰파인더 HUD를 덧입힌다 (`shaders/camcorder.ts`). 장면을 다시 읽지 않고 혼합만 쓰므로 렌더 타깃이 없다.
 * 글자(녹화 시간, REC, 4K·HD·RAW)는 캔버스 아틀라스에 써 두고, 녹화 시간이 바뀔 때(초마다)만 다시 쓴다.
 */
export class CamcorderLayer implements RenderLayer {
  readonly object: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly u = createCamcorderUniforms();
  /** 스크린 패스 뒤에 화면에 바로 그려 HUD가 휘지 않고 그레인이 끼지 않는다. */
  readonly overlay = true;
  private readonly hudAtlas = new HudAtlas();
  private readonly atlas: CanvasTexture;
  private readonly size = new Vector2();
  private recordTime = 0;
  private exposure = 0;

  constructor() {
    this.atlas = new CanvasTexture(this.hudAtlas.canvas);
    this.atlas.colorSpace = NoColorSpace;
    this.atlas.minFilter = LinearFilter;
    this.atlas.generateMipmaps = false;

    const geometry = new BufferGeometry();
    // 화면을 덮는 큰 삼각형 하나 (클립 좌표)
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geometry.boundingSphere = new Sphere();

    const atlasRects = ATLAS_RECTS.map((r) => new Vector4(...r));
    this.object = new Mesh(geometry, createCamcorderMaterial(this.u, this.atlas, atlasRects));
    this.object.frustumCulled = false;
    // 화면 크기는 그리는 순간 렌더러에서 읽는다.
    this.object.onBeforeRender = (renderer: unknown) => this.fitScreen(renderer as WebGPURenderer);
  }

  /**
   * 이번 프레임의 녹화 상태.
   * @param recordTime 녹화한 시간(초). 씬 시간이라 일시 정지하면 멈춘다.
   * @param exposure 노출 눈금을 튀게 하는 밝기 (번개 밝기)
   */
  set(recordTime: number, exposure: number): void {
    this.recordTime = recordTime;
    this.exposure = exposure;
  }

  update(_view: { camera: CameraView; environment: Environment }): void {
    const u = this.u;
    if (this.hudAtlas.update(this.recordTime)) this.atlas.needsUpdate = true;
    u.time.value = this.recordTime;
    u.recOn.value = recDotOn(this.recordTime) ? 1 : 0;
    u.exposure.value = this.exposure;
    // 튜닝 값(`tuning.ts`의 camcorder)은 편집기에서 바꾸면 다음 프레임에 보인다.
    u.margin.value = CAMCORDER.margin;
    u.exposureKick.value = CAMCORDER.exposureKick;
  }

  private fitScreen(renderer: WebGPURenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const u = this.u;
    const unit = hudUnit(this.size.x, this.size.y);
    u.resolution.value.copy(this.size);
    u.unit.value = unit;
    const rects = hudTextRects(this.size.x / unit, this.size.y / unit);
    TEXT_ORDER.forEach((name, i) => {
      const [x, y, w, h] = rects[name];
      u.textScreen[i].value.set(x * unit, y * unit, w * unit, h * unit);
    });
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.atlas.dispose();
  }
}
