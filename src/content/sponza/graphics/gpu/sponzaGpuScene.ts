import { sphereGeometry } from '../../../../lib/geometry';
import { buildGltfScene, imageBytes, parseGlb, readMaterials, type GltfDocument, type GltfMaterialInfo, type GltfTextureInfo } from '../../../../lib/gltf';
import { normalize, type Vec3 } from '../../../../lib/math/math';
import { ShadowFeature, SkyOcclusionFeature, type RenderContext } from '../../../../lib/render';
import { Material, Mesh, Scene, SceneLights } from '../../../../lib/scene';
import { installShading, PBR_MATERIAL } from '../../../../lib/shading/wgsl';
import { ImageTexture, type TextureImage } from '../../../../lib/texture';
import type { CameraView, FrameView } from '../../../../runtime/frame';
import { OCCLUSION_TILE, SHADOW_SIZE, skyDirections } from '../../look';
import { TUNED } from '../../tuning';
import { SPONZA_CLOTH, SponzaCloth, sponzaClothKind } from '../sponzaCloth';
import { SKY_MATERIAL, SPONZA_TYPES } from './sponzaTypes';

/** 하늘 구 반지름 (미터, three 길 `SponzaSky`와 같다). 카메라 먼 면(120m)보다 안쪽이어야 잘리지 않는다 */
const SKY_RADIUS = 100;
/** 그림을 올릴 때 비스듬히 읽는 정도 (three 길은 렌더러 최대값, WebGPU는 16까지) */
const ANISOTROPY = 16;

/** 그림 바이트를 그림으로 푼다 (브라우저 `createImageBitmap`). 풀 수 없으면 `null` (그 그림 없이 그린다) */
export type ImageDecoder = (bytes: Uint8Array, mimeType: string) => Promise<TextureImage | null>;

export interface SponzaGpuOptions {
  /** 모델 바이트 (GLB) */
  readonly source: () => Promise<ArrayBuffer>;
  /** 그림 풀기. 없으면 그림을 쓰지 않는다 */
  readonly decode: ImageDecoder | null;
  /** 바람에 움직이는 천 (`?cloth=off`·움직임 줄이기면 끈다) */
  readonly cloth: boolean;
  readonly onError: (error: unknown) => void;
}

/** 브라우저의 그림 풀기 (three `GLTFLoader`의 `ImageBitmapLoader`와 같은 설정: 알파를 미리 곱하지 않고 색 공간을 바꾸지 않는다) */
export const decodeImage: ImageDecoder = async (bytes, mimeType) => {
  if (typeof createImageBitmap !== 'function') return null;
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return createImageBitmap(new Blob([copy], { type: mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
};

/**
 * Sponza의 gpu 길 장면 (docs/content/sponza.md "두 그리기 길", 포팅 단계 6). three 길 `SponzaLayer`·`SponzaSky`와 같은 모델·재질·빛을 짓는다:
 * three.js 없는 glTF 읽기(`lib/gltf`)로 모델을 scene 데이터로 짓고 공용 PBR(바탕·노멀·금속성 거칠기 그림, 알파 자르기)을 입힌다.
 * 햇빛 그림자는 `ShadowFeature`(해 방향이 바뀌거나 천이 움직일 때만 다시), 둘레 빛 가림은 `SkyOcclusionFeature`(처음 한 번)가 그린다.
 * 두 깊이 그림 모두 three 길처럼 앞뒤 면을 다 그리고, 알파로 자르는 재질은 깊이에서도 자른다.
 */
export class SponzaGpuScene {
  readonly scene = new Scene('sponza');
  readonly ready: Promise<void>;
  /** 개발 콘솔용 수치 */
  readonly stats = { meshes: 0, triangles: 0, textures: 0 };
  readonly cloth: SponzaCloth | null;
  private readonly lights = new SceneLights();
  private readonly shadow = new ShadowFeature({ size: SHADOW_SIZE, depthBias: 0, slopeBias: 0, redraw: 'changed', cull: 'none' });
  private readonly occlusion = new SkyOcclusionFeature({ size: OCCLUSION_TILE, directions: skyDirections(), cull: 'none' });
  private readonly materials: Material[] = [];
  private readonly sky = new Material(SKY_MATERIAL.name, {}, 'sponza sky');
  private readonly skyMesh: Mesh;
  private bounds: { center: Vec3; radius: number } | null = null;
  private camera: CameraView | null = null;
  private clothShadowAt = Number.NEGATIVE_INFINITY;
  private disposed = false;

  constructor(
    private readonly render: RenderContext,
    options: SponzaGpuOptions,
  ) {
    installShading(render);
    for (const type of SPONZA_TYPES) render.materials.register(type);
    render.lights = this.lights;
    render.enable(this.shadow);
    render.enable(this.occlusion);
    this.cloth = options.cloth ? new SponzaCloth() : null;
    this.skyMesh = new Mesh(sphereGeometry({ radius: SKY_RADIUS, widthSegments: 48, heightSegments: 24 }), this.sky, 'sponza sky');
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -8;
    this.scene.add(this.skyMesh);
    render.addScene(this.scene);
    this.ready = options
      .source()
      .then((buffer) => this.load(parseGlb(buffer), options.decode))
      .catch((error: unknown) => options.onError(error));
  }

  private async load(doc: GltfDocument, decode: ImageDecoder | null): Promise<void> {
    const infos = readMaterials(doc);
    const textures = await this.textures(doc, infos, decode);
    if (this.disposed) return;
    for (const info of infos) this.materials.push(this.material(info, textures));
    const fallback = new Material(PBR_MATERIAL.name, { roughness: 1, metallic: 1, exposure: TUNED.environment.exposure }, 'sponza default');
    const model = buildGltfScene(doc, (index) => this.materials[index] ?? fallback, 'sponza');
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    model.root.updateWorld();
    for (const { mesh, material } of model.parts) {
      mesh.castShadow = mesh.receiveShadow = true;
      // 경계: 메시 상자의 꼭짓점 여덟을 월드로 옮긴 상자 (three `Box3.setFromObject`)
      const box = mesh.geometry.boundingBox;
      for (let corner = 0; corner < 8; corner++) {
        const p = mesh.worldMatrix.transformPoint([corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z]);
        for (let c = 0; c < 3; c++) {
          min[c] = Math.min(min[c], p[c]);
          max[c] = Math.max(max[c], p[c]);
        }
      }
      const kind = sponzaClothKind(material);
      if (kind && this.cloth) this.addCloth(mesh, kind);
      this.stats.meshes++;
      this.stats.triangles += mesh.geometry.drawCount / 3;
    }
    const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    this.bounds = { center, radius: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 };
    this.occlusion.setArea(this.bounds);
    this.scene.add(model.root);
  }

  /** glTF 그림을 모두 풀어 텍스처로 (재질이 쓰는 그림만, 같은 그림은 한 번) */
  private async textures(doc: GltfDocument, infos: readonly GltfMaterialInfo[], decode: ImageDecoder | null): Promise<Map<number, ImageTexture>> {
    const out = new Map<number, ImageTexture>();
    if (!decode) return out;
    const used = new Map<number, GltfTextureInfo>();
    for (const m of infos) for (const t of [m.baseColorTexture, m.normalTexture, m.metallicRoughnessTexture]) if (t) used.set(t.image, t);
    await Promise.all(
      [...used].map(async ([image, info]) => {
        const bytes = imageBytes(doc, image);
        const picture = bytes ? await decode(bytes.bytes, bytes.mimeType) : null;
        if (!picture) return;
        // 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 푼다. 그림은 모두 그대로 올린다 (three 길 `NoColorSpace`)
        out.set(
          image,
          new ImageTexture(picture, {
            colorSpace: 'linear',
            flipY: false,
            repeat: info.sampling.repeat,
            pixelated: info.sampling.nearest,
            mipmaps: info.sampling.mipmaps,
            anisotropy: ANISOTROPY,
            label: `sponza image ${image}`,
          }),
        );
      }),
    );
    this.stats.textures = out.size;
    return out;
  }

  /** glTF 재질을 같은 그림과 값을 쓰는 공용 PBR 재질로 (three 길 `SponzaLayer.adopt`) */
  private material(info: GltfMaterialInfo, textures: ReadonlyMap<number, ImageTexture>): Material {
    const m = TUNED.material;
    const material = new Material(
      PBR_MATERIAL.name,
      {
        baseColor: [info.baseColor[0], info.baseColor[1], info.baseColor[2]],
        metallic: info.metallic,
        roughness: info.roughness,
        alphaTest: info.alphaCutoff,
        normalScale: m.normalScale,
        exposure: TUNED.environment.exposure,
      },
      `sponza material ${info.index}`,
    );
    const slot = (name: string, define: string, texture: GltfTextureInfo | null) => {
      const found = texture && textures.get(texture.image);
      if (!found) return;
      material.setTexture(name, found);
      material.define(define, true);
    };
    slot('map', 'MAP', info.baseColorTexture);
    slot('normalMap', 'NORMAL_MAP', info.normalTexture);
    slot('metalRough', 'METAL_ROUGH_MAP', info.metallicRoughnessTexture);
    if (info.alphaCutoff > 0) material.define('ALPHA_TEST', true);
    if (info.doubleSided) material.define('DOUBLE_SIDED', true);
    return material;
  }

  /** 천 메시를 천 시뮬레이션에 넘긴다 (자리·법선을 제 배열로 떼어 낸다. 경계 구는 움직일 때마다 다시 잰다) */
  private addCloth(mesh: Mesh, kind: 'hanging' | 'draped'): void {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    if (!position || !normal || position.itemSize !== 3 || normal.itemSize !== 3) return;
    const positions = Float32Array.from(position.array as ArrayLike<number>);
    const normals = Float32Array.from(normal.array as ArrayLike<number>);
    geometry.setAttribute('position', positions, 3);
    geometry.setAttribute('normal', normals, 3);
    this.cloth!.add({ positions, normals, world: mesh.worldMatrix.elements, written: () => geometry.markChanged() }, kind);
  }

  /** 시각(초)까지 천을 바람에 움직인다 (콘텐츠 `update`가 부른다) */
  advance(seconds: number): void {
    if (this.bounds) this.cloth?.update(seconds, this.camera);
  }

  /** 튜닝 값을 빛·재질·하늘에 쓴다. 그리기 전에 부른다 (`hdr`: HDR 카메라로 볼지) */
  sync(view: FrameView, hdr: boolean): void {
    this.camera = view.camera;
    const e = TUNED.environment;
    const m = TUNED.material;
    const scale = (c: readonly number[], k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
    const sun = normalize(e.sunDirection) as Vec3;
    this.lights.setSun(sun, scale(e.sunColor, e.sunIntensity)).setAmbient(scale(e.skyColor, e.ambientIntensity), scale(e.groundColor, e.ambientIntensity));
    const b = this.bounds;
    if (b) {
      const shadow = { center: b.center, radius: b.radius, distance: b.radius * 2, range: [b.radius * 0.5, b.radius * 3.5] as const, bias: m.shadowBias, normalBias: m.shadowNormalBias, softness: 1.5 };
      if (JSON.stringify(this.lights.sun.shadow) !== JSON.stringify(shadow)) this.lights.setShadow(shadow);
    }
    this.occlusion.setReading(m.occlusionBias, m.occlusionStrength);
    for (const material of this.materials) material.set('exposure', e.exposure).set('normalScale', m.normalScale);
    // 천이 움직이는 동안 햇빛 그림자를 `shadowInterval`마다 다시 그린다
    const now = performance.now();
    if (this.cloth?.changed && now - this.clothShadowAt >= SPONZA_CLOTH.shadowInterval * 1000) {
      this.shadow.invalidate();
      this.cloth.changed = false;
      this.clothShadowAt = now;
    }
    const radius = (e.sunDiscDegrees * Math.PI) / 180;
    this.skyMesh.setPosition(view.camera.position[0], view.camera.position[1], view.camera.position[2]);
    this.sky
      .set('zenith', [...e.skyZenith])
      .set('horizon', [...e.skyHorizon])
      .set('hdr', hdr ? 1 : 0)
      // 하늘도 재질과 같은 장면 밝기 배율(`exposure`)을 받는다. 그래야 하늘과 마당의 밝기 비가 노출과 상관없다.
      .set('brightness', e.skyBrightness * e.exposure)
      .set('sunDirection', sun)
      .set('sunColor', scale(e.sunColor, e.sunDisc * e.exposure))
      .set('sunInner', Math.cos(radius * 0.8))
      .set('sunOuter', Math.cos(radius * 1.25));
  }

  dispose(): void {
    this.disposed = true;
    this.render.removeScene(this.scene);
    this.render.disable(this.shadow.name);
    this.render.disable(this.occlusion.name);
  }
}
