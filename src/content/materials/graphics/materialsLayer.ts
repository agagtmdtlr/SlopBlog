import { BoxGeometry, CapsuleGeometry, Group, Matrix3, Matrix4, Mesh, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Material, type CubeTexture, type WebGPURenderer } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CameraView, FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { createNodeRoomEnvironment, createOutlineNodeMaterial, createPbrNodeMaterial, createToonNodeMaterial } from '../../../lib/shading/node';
import { SURFACE_KINDS } from '../../../lib/shading';
import type { EnvironmentMap } from '../../../lib/shading';
import { cellCenter, CUBE_RADIUS, CUBE_SIZE, MATERIAL_STYLES, type MaterialStyle, type MaterialStyleId } from '../styles';
import { createGlowColorMaterial, createAuroraMaterial, createCathodeMaterial, createQuicksandMaterial, createSunsetMaterial } from '../shaders/emissive';
import { createTitaniumMaterial } from '../shaders/metal';
import { createFrostedMaterial, createJellyMaterial, jellyPosition, type JellyDeform } from '../shaders/glass';
import { jellyIdle, JellySpring, pickRay, raySphere, squashMatrix } from '../jelly';
import { createGlowShell } from '../shaders/common';
import { createMaterialLabels } from './labels';
import { EYES, SHELL_SCALE, SHELLS, type Rgb } from './look';


/**
 * 재질 격자: 아홉 스타일을 3 × 3 칸에 하나씩 둔 층 (docs/content/materials.md).
 * 칸마다 몸(구 또는 둥근 큐브) + 눈 둘 + 스타일에 따라 둘레 빛 껍데기·뒤 장식·속 물체가 붙고, 몸 위에 이름표가 뜬다.
 * 젤리는 누르면(마우스·터치) 그 점의 방향으로 눌렸다 되튄다.
 */
export class MaterialsLayer implements RenderLayer {
  readonly object = new Group();
  private readonly light = new Vector3();
  private readonly resolution = new Vector2(1, 1);
  /** 티타늄 결 재질: 환경 맵은 렌더러가 생긴 뒤(`prepare`) 잇는다 */
  private readonly titanium = createTitaniumMaterial(this.light);
  private environment: EnvironmentMap | null = null;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly cells: Group[] = [];
  private readonly labels: ReturnType<typeof createMaterialLabels> | null;
  /** 젤리 눌러 보기: 스프링, 몸과 껍데기가 읽는 uniform, 몸과 함께 눌리는 속 물체·눈 묶음 */
  private readonly jelly = new JellySpring();
  private readonly jellyAxis = uniform(new Vector3(0, 1, 0));
  private readonly jellyAmount = uniform(0);
  private readonly jellyIdle = uniform(0);
  private readonly jellyDeform = { idle: this.jellyIdle, axis: this.jellyAxis, amount: this.jellyAmount } as unknown as JellyDeform;
  private readonly jellyInner = new Group();
  private jellyCell: Group | null = null;
  private camera: CameraView | null = null;
  private lastTime = performance.now() / 1000;
  private readonly squash = { idle: new Matrix3(), press: new Matrix3(), both: new Matrix3() };
  private readonly cellInverse = new Matrix4();
  private readonly hitLocal = new Vector3();
  private readonly onPointerDown = (event: PointerEvent) => this.pressAt(event);
  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') this.canvas.style.cursor = this.jellyHit(event) ? 'pointer' : '';
  };

  /** `labels: false`면 이름표를 빼고 그린다 (그림 그릴 문서가 없는 두 길 픽셀 견주기) */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: { readonly labels?: boolean } = {},
  ) {
    this.labels = options.labels === false ? null : createMaterialLabels();
    const sphere = this.keep(new SphereGeometry(1, 64, 40));
    const cube = this.keep(new RoundedBoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE, 8, CUBE_RADIUS));
    const eye = this.keep(new CapsuleGeometry(0.075, 0.22, 6, 16));
    MATERIAL_STYLES.forEach((style, index) => {
      const cell = new Group();
      cell.position.set(...cellCenter(index));
      const body = style.shape === 'sphere' ? sphere : cube;
      const half = style.shape === 'sphere' ? 1 : CUBE_SIZE / 2;
      this.build(cell, style, body, half, eye);
      this.object.add(cell);
      this.cells.push(cell);
    });
    // 이름표는 칸 밖(돌지 않는 자리)에 한 메시로 둔다
    if (this.labels) this.object.add(this.labels.mesh);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
  }

  /** 환경 맵(티타늄 반사)은 렌더러가 있어야 그릴 수 있어 첫 그리기 전에 만든다 */
  prepare(renderer: WebGPURenderer): void {
    if (this.environment) return;
    this.environment = createNodeRoomEnvironment(renderer, { size: 128 });
    this.titanium.setEnvironment(this.environment.texture as CubeTexture, this.environment.maxLod);
  }

  update(view: FrameView): void {
    this.light.fromArray(view.environment.lightDirection).normalize();
    this.resolution.set(Math.max(1, this.canvas.width), Math.max(1, this.canvas.height));
    this.camera = view.camera;
    const t = performance.now() / 1000;
    this.cells.forEach((cell, i) => {
      cell.rotation.y = Math.sin(t * 0.6 + i) * 0.35;
      cell.rotation.z = Math.sin(t * 0.4 + i * 1.7) * 0.06 + 0.1;
    });
    this.updateJelly(t - this.lastTime, t);
    this.lastTime = t;
  }

  /** 젤리 스프링을 풀어 uniform과 속 물체 묶음의 행렬을 맞춘다 (CPU 일은 값 몇 개뿐, 정점은 GPU가 옮긴다) */
  private updateJelly(seconds: number, t: number): void {
    this.jelly.advance(seconds);
    const idle = jellyIdle(t);
    this.jellyIdle.value = idle;
    this.jellyAmount.value = this.jelly.amount;
    this.jellyAxis.value.fromArray(this.jelly.axis);
    // 속 물체·눈: 몸과 같은 차례(쉴 때 출렁임 다음 눌림)로 같은 행렬을 건다
    this.squash.idle.set(...(squashMatrix([0, 1, 0], idle) as [number, number, number, number, number, number, number, number, number]));
    this.squash.press.set(...(squashMatrix(this.jelly.axis, this.jelly.amount) as [number, number, number, number, number, number, number, number, number]));
    this.squash.both.multiplyMatrices(this.squash.press, this.squash.idle);
    this.jellyInner.matrix.setFromMatrix3(this.squash.both);
    this.jellyInner.matrixWorldNeedsUpdate = true;
  }

  /** 화면 점이 젤리 몸에 닿으면 몸 좌표의 닿은 점, 아니면 null */
  private jellyHit(event: PointerEvent): Vector3 | null {
    if (!this.camera || !this.jellyCell) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((event.clientY - rect.top) / rect.height) * 2;
    const ray = pickRay(this.camera, ndcX, ndcY, rect.width / rect.height);
    const cell = this.jellyCell;
    const hit = raySphere(this.camera.position, ray, [cell.position.x, cell.position.y, cell.position.z], 1);
    if (!hit) return null;
    cell.updateMatrixWorld();
    this.cellInverse.copy(cell.matrixWorld).invert();
    return this.hitLocal.fromArray(hit).applyMatrix4(this.cellInverse);
  }

  /** 젤리를 누른 점의 방향으로 눌러 되튀게 한다 */
  private pressAt(event: PointerEvent): void {
    const local = this.jellyHit(event);
    if (local) this.jelly.press([local.x, local.y, local.z]);
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.style.cursor = '';
    this.environment?.dispose();
    this.titanium.dispose();
    this.labels?.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }

  private keep<T extends BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private material<T extends Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private bodyMaterial(id: MaterialStyleId): Material {
    switch (id) {
      case 'frosted':
        return createFrostedMaterial();
      case 'quicksand':
        return createQuicksandMaterial();
      case 'cathode':
        return createCathodeMaterial({ half: CUBE_SIZE / 2, radius: CUBE_RADIUS });
      case 'aurora':
        return createAuroraMaterial();
      case 'sunset':
        return createSunsetMaterial();
      case 'jelly':
        return createJellyMaterial(this.jellyDeform);
      case 'titanium':
        return this.titanium.material;
      case 'clay':
        return createPbrNodeMaterial({
          baseColor: [0.62, 0.62, 0.6],
          roughness: 0.92,
          lightDir: this.light,
          lightColor: [1.7, 1.7, 1.7],
          skyColor: [0.5, 0.52, 0.56],
          groundColor: [0.12, 0.12, 0.13],
          surface: SURFACE_KINDS.clay,
          metersPerUnit: 4,
        });
      case 'toon':
        return createToonNodeMaterial({ color: [0.72, 0.95, 0.32], lightDir: this.light, shadeEdges: [0.2, -0.35], shadeLevels: [1, 0.82, 0.62], rim: 0 });
    }
  }

  private build(cell: Group, style: MaterialStyle, body: BufferGeometry, half: number, eye: BufferGeometry): void {
    const bodyMaterial = this.material(this.bodyMaterial(style.id));
    const mesh = new Mesh(body, bodyMaterial);
    // 반투명 몸은 둘레 빛 껍데기 다음에 그려, 뒷배경 읽기에 빛이 담기고 몸 안쪽을 껍데기가 덮지 않는다
    mesh.renderOrder = style.id === 'frosted' || style.id === 'jelly' ? 2 : 1;
    cell.add(mesh);

    const shell = SHELLS[style.id];
    if (shell) {
      const glowMaterial = this.material(createGlowShell(shell[0], shell[1]));
      // 젤리 껍데기는 몸과 함께 눌린다
      if (style.id === 'jelly') glowMaterial.positionNode = jellyPosition(this.jellyDeform);
      const glow = new Mesh(body, glowMaterial);
      glow.scale.setScalar(SHELL_SCALE);
      glow.renderOrder = 0;
      cell.add(glow);
    }
    if (style.id === 'toon') {
      const ink = this.material(createOutlineNodeMaterial({ thickness: 9, resolution: this.resolution, ink: [0.45, 0.2, 0.85] }));
      cell.add(new Mesh(body, ink));
    }

    // 젤리는 속 물체·눈을 몸과 함께 눌리는 묶음에 넣는다
    const inner = style.id === 'jelly' ? this.jellyInner : cell;
    if (style.id === 'jelly') {
      this.jellyCell = cell;
      this.jellyInner.matrixAutoUpdate = false;
      cell.add(this.jellyInner);
    }

    // 눈: 몸 앞면 위에 얹는다. 젤리는 몸 속에 있어 흐리게 비친다.
    const eyeMaterial = this.material(createGlowColorMaterial(EYES[style.id]));
    const front = style.id === 'jelly' ? half * 0.45 : style.shape === 'sphere' ? half * 0.965 : half;
    for (const x of [-0.26, 0.26]) {
      const e = new Mesh(eye, eyeMaterial);
      e.position.set(x, -0.1, front);
      e.scale.z = 0.4;
      inner.add(e);
    }

    if (style.id === 'frosted') this.addBars(cell, [[1, 0.45, 0.6], [1, 0.9, 0.35], [0.4, 0.9, 0.7], [0.95, 0.95, 1]]);
    if (style.id === 'jelly') {
      // 몸 속에 비칠 노란 물체
      const core = new Mesh(this.keep(new BoxGeometry(0.8, 0.8, 0.8)), this.material(createGlowColorMaterial([1, 0.9, 0.3])));
      core.position.set(0, -0.2, 0);
      inner.add(core);
    }
  }

  /** 반투명 몸 뒤에 세울 색 막대: 뒷배경 흐림이 보이게 하는 장식 */
  private addBars(cell: Group, colors: readonly Rgb[]): void {
    const geometry = this.keep(new BoxGeometry(0.22, 1.9, 0.1));
    colors.forEach((color, i) => {
      const bar = new Mesh(geometry, this.material(createGlowColorMaterial(color)));
      bar.position.set((i - (colors.length - 1) / 2) * 0.42, 0, -1.4);
      cell.add(bar);
    });
  }
}
