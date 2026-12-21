import {
  type BufferAttribute,
  Box3,
  DynamicDrawUsage,
  type CoordinateSystem,
  DepthTexture,
  DoubleSide,
  Group,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  Sphere,
  Vector3,
  WebGLCoordinateSystem,
  WebGPUCoordinateSystem,
  type Material,
  type MeshStandardMaterial,
  type Texture,
} from 'three';
import { MeshBasicNodeMaterial, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CameraView, FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { assetUrl } from '../../../lib/assets/assetUrl';
import { PBR_OCCLUSION_VIEWS, type SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import { clothEnabled, OCCLUSION_TILE, SHADOW_SIZE, skyDirections as skyDirectionList } from '../look';
import { SPONZA_TUNING, TUNED } from '../tuning';
import { SPONZA_CLOTH, SponzaCloth, sponzaClothKind, type SponzaClothKind } from './sponzaCloth';

/** 하늘 가림 깊이 그림 묶음 한 줄의 칸 수 (4 × 4 = 16 방향) */
const OCCLUSION_GRID = 4;

/**
 * 깊이 텍스처 하나만 단 렌더 타깃 (색 첨부 없음, `count: 0`). 비교 함수를 달아 셰이더가 하드웨어 비교 샘플로 읽는다.
 */
function depthTarget(width: number, height: number): RenderTarget {
  const depth = new DepthTexture(width, height);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = LinearFilter;
  depth.magFilter = LinearFilter;
  return new RenderTarget(width, height, { depthTexture: depth, depthBuffer: true, count: 0 });
}

/** 하늘 쪽 방향들 (three 벡터, `look.ts`의 `skyDirections`) */
export function skyDirections(): Vector3[] {
  return skyDirectionList().map(([x, y, z]) => new Vector3(x, y, z));
}

/**
 * 방향 `direction`에서 `bounds` 전체를 내려다보는 직교 카메라. 깊이는 구 둘레만 덮어 정밀도를 아낀다.
 */
function orthoFrom(direction: Vector3, bounds: Sphere, system: CoordinateSystem, camera = new OrthographicCamera()): OrthographicCamera {
  const r = bounds.radius;
  // 렌더러가 그릴 때 쓰는 좌표계(WebGPU는 깊이 0~1, WebGL2 대체는 -1~1)로 투영을 만들어야 깊이 그림 자리와 맞는다.
  camera.coordinateSystem = system;
  camera.left = -r;
  camera.right = r;
  camera.top = r;
  camera.bottom = -r;
  camera.near = r * 0.5;
  camera.far = r * 3.5;
  camera.position.copy(bounds.center).addScaledVector(direction, r * 2);
  // 거의 바로 위에서 볼 때 위쪽이 시선과 나란하지 않게 고른다.
  camera.up.set(0, 1, 0);
  if (Math.abs(direction.y) > 0.99) camera.up.set(0, 0, 1);
  camera.lookAt(bounds.center);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

/**
 * 월드 자리를 깊이 그림 자리(xyz 0~1)로 옮기는 행렬. `tile`이 있으면 그 칸 안으로 줄인다.
 * 두 백엔드(WebGPU와 WebGL2 대체) 모두 깊이 그림 행이 위부터라 y를 뒤집는다. 깊이는 WebGPU 좌표계(0~1)면 그대로,
 * WebGL 좌표계(-1~1)면 0~1로 줄인다.
 */
export function textureMatrix(
  camera: OrthographicCamera,
  out: Matrix4,
  tile?: { col: number; row: number; grid: number },
): Matrix4 {
  const g = tile?.grid ?? 1;
  const col = tile?.col ?? 0;
  const row = tile?.row ?? 0;
  const gpu = camera.coordinateSystem === WebGPUCoordinateSystem;
  const [zScale, zOffset] = gpu ? [1, 0] : [0.5, 0.5];
  const bias = new Matrix4().set(0.5 / g, 0, 0, (0.5 + col) / g, 0, -0.5 / g, 0, (0.5 + row) / g, 0, 0, zScale, zOffset, 0, 0, 0, 1);
  return out.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}

/** 렌더러가 그릴 때 카메라에 씌우는 좌표계 (WebGPU 백엔드면 WebGPU, WebGL2 대체면 WebGL) */
function coordinateSystemOf(renderer: WebGPURenderer): CoordinateSystem {
  return renderer.coordinateSystem === WebGPUCoordinateSystem ? WebGPUCoordinateSystem : WebGLCoordinateSystem;
}

interface SponzaMesh {
  mesh: Mesh;
  material: Material;
  depth: Material;
}

/**
 * Sponza 모델을 공용 PBR 재질(바탕·노멀·금속성 거칠기 그림, 알파 자르기)로 그리는 층.
 * 햇빛 그림자와 하늘 가림 깊이 그림은 `prepare`에서 그린다: 하늘 가림은 한 번, 그림자는 해 방향이 바뀔 때와
 * 천이 바람에 움직이는 동안(`SPONZA_CLOTH.shadowInterval`마다 한 번) 다시 그린다. 천은 `SponzaCloth`가 움직인다.
 */
export class SponzaLayer implements RenderLayer {
  readonly object = new Group();
  readonly bounds = new Sphere();
  readonly ready: Promise<void>;
  /** 개발 콘솔용 수치 */
  readonly stats = { meshes: 0, triangles: 0, shadowRenders: 0 };
  /** 바람에 움직이는 천 (`?cloth=off`·움직임 줄이기면 `null`) */
  readonly cloth: SponzaCloth | null;

  private readonly meshes: SponzaMesh[] = [];
  private readonly shadowTarget = depthTarget(SHADOW_SIZE, SHADOW_SIZE);
  private readonly occlusionTarget = depthTarget(OCCLUSION_TILE * OCCLUSION_GRID, OCCLUSION_TILE * OCCLUSION_GRID);
  private readonly shadowCamera = new OrthographicCamera();
  private readonly shadowMatrix = new Matrix4();
  private readonly directions = skyDirections();
  private readonly occlusionMatrices = Array.from({ length: PBR_OCCLUSION_VIEWS }, () => new Matrix4());
  private readonly depthOpaque = new MeshBasicNodeMaterial({ colorWrite: false, side: DoubleSide });
  private readonly textures = new Set<Texture>();
  private loaded = false;
  private occlusionDrawn = false;
  private shadowDirection = new Vector3(Number.NaN, 0, 0);
  /** 가장 최근 프레임의 카메라 (천을 볼 때만 푼다) */
  private camera: CameraView | null = null;
  /** 천 때문에 그림자를 마지막으로 다시 그린 때 (ms) */
  private clothShadowAt = Number.NEGATIVE_INFINITY;

  // 모든 재질이 같은 객체를 참조한다. `update`가 튜닝 값으로 채운다.
  private readonly uniforms = {
    lightDir: { value: new Vector3(0, 1, 0) },
    lightColor: { value: new Vector3(1, 1, 1) },
    skyColor: { value: new Vector3() },
    groundColor: { value: new Vector3() },
    exposure: SPONZA_TUNING.uniform('environment', 'exposure'),
    normalScale: SPONZA_TUNING.uniform('material', 'normalScale'),
    shadowBias: SPONZA_TUNING.uniform('material', 'shadowBias'),
    shadowNormalBias: SPONZA_TUNING.uniform('material', 'shadowNormalBias'),
    occlusionBias: SPONZA_TUNING.uniform('material', 'occlusionBias'),
    occlusionStrength: SPONZA_TUNING.uniform('material', 'occlusionStrength'),
    occlusionViews: { value: 0 },
  };

  /** 장면 광원 묶음 (`lib/shading`의 `SceneLights`): 해(방향·색·그림자)와 하늘·땅 앰비언트. 모든 재질이 이 묶음 하나를 참조하고 `update`가 튜닝 값으로 채운다 */
  private readonly lights: SceneLights = {
    sun: {
      direction: this.uniforms.lightDir,
      color: this.uniforms.lightColor,
      shadow: {
        texture: this.shadowTarget.depthTexture!,
        matrix: this.shadowMatrix,
        bias: this.uniforms.shadowBias,
        normalBias: this.uniforms.shadowNormalBias,
        texel: 1 / SHADOW_SIZE,
      },
    },
    ambient: { sky: this.uniforms.skyColor, ground: this.uniforms.groundColor },
  };

  /**
   * `options.source`를 주면 그 GLB 바이트를 읽는다 (확인 도구가 그림을 뺀 모델로 두 길을 견줄 때). 기본은 리소스 `sponza/model`.
   * `options.cloth`가 거짓이면 천을 움직이지 않는다 (기본: `clothEnabled()`).
   */
  constructor(onError: (error: unknown) => void, options: { source?: ArrayBuffer; cloth?: boolean } = {}) {
    this.cloth = (options.cloth ?? clothEnabled()) ? new SponzaCloth() : null;
    const loader = new GLTFLoader();
    const load = options.source ? loader.parseAsync(options.source, '') : loader.loadAsync(assetUrl('sponza/model'));
    this.ready = load
      .then((gltf) => {
        gltf.scene.updateMatrixWorld(true);
        new Box3().setFromObject(gltf.scene).getBoundingSphere(this.bounds);
        // 천은 glTF 재질 번호로 고른다. 재질을 공용 PBR로 바꾸기 전에 번호를 읽어 둔다.
        const parser = gltf.parser;
        gltf.scene.traverse((node) => {
          if (!(node instanceof Mesh)) return;
          const kind = sponzaClothKind(parser.associations.get(node.material as Material)?.materials);
          if (kind && this.cloth) this.addCloth(node, kind);
          this.adopt(node);
        });
        this.object.add(gltf.scene);
        this.loaded = true;
      })
      .catch((error: unknown) => onError(error));
  }

  /** 천 메시를 천 시뮬레이션에 넘긴다 (자리·법선을 제 배열로 떼어 내고, 흔들린 천이 잘리지 않게 경계 구를 넓힌다) */
  private addCloth(mesh: Mesh, kind: SponzaClothKind): void {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position') as BufferAttribute;
    const normal = geometry.getAttribute('normal') as BufferAttribute;
    if (!position?.isBufferAttribute || !normal?.isBufferAttribute || position.itemSize !== 3 || normal.itemSize !== 3) return;
    // glTF 버퍼를 다른 메시와 나눠 쓸 수 있어 제 배열로 떼어 낸다
    position.array = Float32Array.from(position.array as ArrayLike<number>);
    normal.array = Float32Array.from(normal.array as ArrayLike<number>);
    position.setUsage(DynamicDrawUsage);
    normal.setUsage(DynamicDrawUsage);
    mesh.updateWorldMatrix(true, false);
    const reach = this.cloth!.add(
      {
        positions: position.array as Float32Array,
        normals: normal.array as Float32Array,
        world: mesh.matrixWorld.elements,
        written: () => {
          position.needsUpdate = true;
          normal.needsUpdate = true;
        },
      },
      kind,
    );
    geometry.computeBoundingSphere();
    if (geometry.boundingSphere) geometry.boundingSphere.radius += reach;
  }

  /** three.js glTF 재질을 같은 그림과 값을 쓰는 공용 PBR 재질로 바꾼다. */
  private adopt(mesh: Mesh): void {
    const source = mesh.material as MeshStandardMaterial;
    // 공용 PBR은 바탕 그림을 셰이더에서 sRGB → 선형으로 푼다. 그림은 모두 그대로 올린다.
    for (const texture of [source.map, source.normalMap, source.roughnessMap]) {
      if (!texture) continue;
      texture.colorSpace = NoColorSpace;
      texture.needsUpdate = true;
      this.textures.add(texture);
    }
    const u = this.uniforms;
    const material = createPbrNodeMaterial({
      baseColor: [source.color.r, source.color.g, source.color.b],
      metallic: source.metalness,
      roughness: source.roughness,
      map: source.map,
      normalMap: source.normalMap,
      normalScale: u.normalScale,
      metalRoughMap: source.roughnessMap,
      alphaTest: source.alphaTest,
      side: source.side,
      lights: this.lights,
      exposure: u.exposure,
      occlusion: {
        texture: this.occlusionTarget.depthTexture!,
        matrices: this.occlusionMatrices,
        directions: this.directions.concat(Array.from({ length: PBR_OCCLUSION_VIEWS - this.directions.length }, () => new Vector3(0, 1, 0))),
        views: u.occlusionViews,
        bias: u.occlusionBias,
        strength: u.occlusionStrength,
      },
    });
    // 잎·천처럼 알파로 자르는 재질은 그림자에서도 잘라야 구멍으로 빛이 든다.
    const depth =
      source.alphaTest > 0 && source.map
        ? new MeshBasicNodeMaterial({ colorWrite: false, side: DoubleSide, map: source.map, alphaTest: source.alphaTest })
        : this.depthOpaque;
    source.dispose();
    mesh.material = material;
    this.meshes.push({ mesh, material, depth });
    this.stats.meshes++;
    const index = mesh.geometry.index;
    this.stats.triangles += (index ? index.count : mesh.geometry.attributes.position.count) / 3;
  }

  /** 시각(초)까지 천을 바람에 움직인다 (콘텐츠 `update`가 부른다) */
  advance(seconds: number): void {
    if (this.loaded) this.cloth?.update(seconds, this.camera);
  }

  update(view: FrameView): void {
    this.camera = view.camera;
    const e = TUNED.environment;
    const u = this.uniforms;
    u.lightDir.value.set(...e.sunDirection).normalize();
    u.lightColor.value.set(...e.sunColor).multiplyScalar(e.sunIntensity);
    u.skyColor.value.set(...e.skyColor).multiplyScalar(e.ambientIntensity);
    u.groundColor.value.set(...e.groundColor).multiplyScalar(e.ambientIntensity);
  }

  prepare(renderer: WebGPURenderer): void {
    if (!this.loaded) return;
    if (!this.occlusionDrawn) {
      const anisotropy = renderer.getMaxAnisotropy();
      for (const texture of this.textures) {
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
      }
      this.drawOcclusion(renderer);
      this.occlusionDrawn = true;
    }
    const sun = this.uniforms.lightDir.value;
    const now = performance.now();
    const clothMoved = this.cloth?.changed === true && now - this.clothShadowAt >= SPONZA_CLOTH.shadowInterval * 1000;
    if (!sun.equals(this.shadowDirection) || clothMoved) {
      this.shadowDirection.copy(sun);
      this.drawShadow(renderer, sun);
      if (this.cloth) this.cloth.changed = false;
      this.clothShadowAt = now;
    }
  }

  /** 모든 메시를 깊이 재질로 바꿔 `draw`를 부르고 되돌린다. */
  private withDepthMaterials(draw: () => void): void {
    for (const m of this.meshes) m.mesh.material = m.depth;
    try {
      draw();
    } finally {
      for (const m of this.meshes) m.mesh.material = m.material;
    }
  }

  private drawShadow(renderer: WebGPURenderer, sun: Vector3): void {
    orthoFrom(sun, this.bounds, coordinateSystemOf(renderer), this.shadowCamera);
    textureMatrix(this.shadowCamera, this.shadowMatrix);
    this.withDepthMaterials(() => {
      renderer.setRenderTarget(this.shadowTarget);
      renderer.clear();
      renderer.render(this.object, this.shadowCamera);
    });
    this.stats.shadowRenders++;
  }

  private drawOcclusion(renderer: WebGPURenderer): void {
    const target = this.occlusionTarget;
    const camera = new OrthographicCamera();
    const system = coordinateSystemOf(renderer);
    target.scissorTest = false;
    target.viewport.set(0, 0, target.width, target.height);
    renderer.setRenderTarget(target);
    renderer.clear();
    // WebGPU는 그리기 시작 때 지우면 가위와 상관없이 타깃 전체를 지운다. 칸마다 그릴 때는 지우지 않는다.
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.withDepthMaterials(() => {
      this.directions.forEach((direction, i) => {
        const col = i % OCCLUSION_GRID;
        const row = Math.floor(i / OCCLUSION_GRID);
        orthoFrom(direction, this.bounds, system, camera);
        textureMatrix(camera, this.occlusionMatrices[i], { col, row, grid: OCCLUSION_GRID });
        target.viewport.set(col * OCCLUSION_TILE, row * OCCLUSION_TILE, OCCLUSION_TILE, OCCLUSION_TILE);
        target.scissor.copy(target.viewport);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
        renderer.render(this.object, camera);
      });
    });
    renderer.autoClear = autoClear;
    target.scissorTest = false;
    target.viewport.set(0, 0, target.width, target.height);
    this.uniforms.occlusionViews.value = this.directions.length;
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.material.dispose();
      if (m.depth !== this.depthOpaque) m.depth.dispose();
      m.mesh.geometry.dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.depthOpaque.dispose();
    this.shadowTarget.dispose();
    this.occlusionTarget.dispose();
  }
}
