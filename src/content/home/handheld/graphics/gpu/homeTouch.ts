import { attributeAt } from '../../../../../lib/geometry';
import type { HandheldControl as ModelControl } from '../../../../../lib/handheld/model';
import { Matrix4, Ray, type Vec3 } from '../../../../../lib/math';
import { intersectMeshes, type Mesh, type MeshHit } from '../../../../../lib/scene';
import { dragSwivel } from '../../chairSwivel';
import { meshesOf } from '../../look/deskNodes';
import { MONITOR, monitorButtonAt } from '../../look/monitor';
import { mouseGrab, screenToSlide, slideToScreen, type MouseGrab } from '../../look/mouse';
import { playButtonAt } from '../../playButton';
import type { HandheldControl } from '../../view';
import type { HomeGpuScene } from './homeGpuScene';

/** 누른 곳: 게임기 버튼·화면, 모니터 화면·버튼, 책상 위 키보드 키캡·마우스, 스피커·라디오, 로봇, 선풍기, 의자, 창 */
export type HomeTarget =
  | { readonly kind: 'handheld'; readonly control: ModelControl }
  | { readonly kind: 'monitor'; readonly control: HandheldControl; readonly side: boolean }
  | { readonly kind: 'key'; readonly mesh: Mesh }
  | { readonly kind: 'mouse'; readonly mesh: Mesh; readonly button: boolean }
  | { readonly kind: 'speaker' }
  | { readonly kind: 'robot' }
  | { readonly kind: 'fan' }
  | { readonly kind: 'tv' }
  | { readonly kind: 'chair' }
  | { readonly kind: 'window' };

/** 누른 곳과 그 자리 (월드), 모니터 화면이면 화면 자리 (u 왼쪽 → 오른쪽, v 아래 → 위, 0~1) */
export interface HomeHit {
  readonly target: HomeTarget;
  readonly point: Vec3;
  readonly screenUv: readonly [number, number] | null;
}

/** 옆 모니터(로파이) 이름 */
const SIDE_MONITOR = 'monitor2';

/**
 * gpu 길 장면 누르기 (docs/plans/webgpuPort/homePort.md H7b): 화면 자리(NDC)의 광선으로 누를 수 있는 메시만 골라(다른 소품은 가리지 않는다)
 * 무엇을 눌렀는지 가리고, 누른 것의 움직임(키·버튼 누르기, 마우스 끌기, 의자 돌리기, 창 끌기, 선풍기·로봇)을 장면 노드에 적는다. DOM은 모른다 (`homeInput.ts`가 잇는다).
 */
export class HomeTouch {
  private readonly mouseGrab: MouseGrab | null;
  private readonly inverse = new Matrix4();
  private readonly ray = new Ray();

  constructor(
    private readonly scene: HomeGpuScene,
    /** 지난 프레임의 투영 × 뷰 (열 우선 16개, 아직 안 그렸으면 null) */
    private readonly viewProjection: () => readonly number[] | null,
  ) {
    const mouse = this.object('mouse')?.mouse;
    this.mouseGrab = mouse ? mouseGrab(mouse) : null;
  }

  private object(kind: string) {
    return this.scene.nodes.objects.find((o) => o.instance.kind === kind)?.instance;
  }

  /** 화면 자리(NDC, −1~1, 위 +1)에서 나가는 광선. 아직 그리지 않았으면 null */
  rayAt(x: number, y: number): Ray | null {
    const vp = this.viewProjection();
    if (!vp) return null;
    return this.ray.setFromCamera(x, y, this.inverse.fromArray(vp).invert());
  }

  /** 월드 점의 화면 자리 (NDC) */
  project(point: Vec3): Vec3 | null {
    const vp = this.viewProjection();
    return vp ? Matrix4.from(vp).transformPoint(point) : null;
  }

  /** 화면 자리(NDC)에 보이는 누를 것 */
  pick(x: number, y: number): HomeHit | null {
    const ray = this.rayAt(x, y);
    if (!ray) return null;
    this.scene.scene.updateWorld();
    const kinds = new Map<Mesh, (hit: MeshHit) => HomeHit | null>();
    const add = (meshes: readonly Mesh[] | undefined, read: (hit: MeshHit) => HomeHit | null) => {
      for (const mesh of meshes ?? []) kinds.set(mesh, read);
    };
    const simple = (target: HomeTarget) => (hit: MeshHit) => ({ target, point: hit.point, screenUv: null });
    for (const { id, instance } of this.scene.nodes.objects) {
      switch (instance.kind) {
        case 'chair':
          add(meshesOf(instance.node), simple({ kind: 'chair' }));
          break;
        case 'keyboard':
          add(instance.pickables, (hit) => ({ target: { kind: 'key', mesh: hit.mesh }, point: hit.point, screenUv: null }));
          break;
        case 'mouse': {
          const buttons = new Set<Mesh>(instance.mouse?.buttons ?? []);
          add(instance.pickables, (hit) => ({ target: { kind: 'mouse', mesh: hit.mesh, button: buttons.has(hit.mesh) }, point: hit.point, screenUv: null }));
          break;
        }
        case 'speaker':
        case 'radio':
          add(instance.pickables, simple({ kind: 'speaker' }));
          break;
        case 'robot':
          add(instance.pickables, simple({ kind: 'robot' }));
          break;
        case 'fan':
          add(instance.pickables, simple({ kind: 'fan' }));
          break;
        case 'tvCrate':
          add(instance.pickables, simple({ kind: 'tv' }));
          break;
        case 'monitor': {
          const parts = this.scene.monitorParts.get(id);
          if (parts) add(parts.meshes, (hit) => this.monitorHit(id, parts.screen, hit));
          break;
        }
      }
    }
    add([this.scene.windowHandle], simple({ kind: 'window' }));
    const handheld = this.scene.handheld;
    add(handheld.pickables, (hit) => {
      const control = handheld.controlAt(hit.mesh, hit.point);
      return control ? { target: { kind: 'handheld', control }, point: hit.point, screenUv: null } : null;
    });
    const hit = intersectMeshes(ray, kinds.keys());
    return hit ? (kinds.get(hit.mesh)?.(hit) ?? null) : null;
  }

  /** 모니터: 화면이면 화면 자리와 (보이는 플레이 버튼 위면) `play`, 케이스면 아래 띠 버튼 */
  private monitorHit(id: string, screen: Mesh | null, hit: MeshHit): HomeHit | null {
    const side = id === SIDE_MONITOR;
    if (hit.mesh === screen) {
      const uv = attributeAt(hit.mesh.geometry, hit, 'uv');
      // 메시 uv는 glTF 그대로 v가 아래로 간다. 누르기는 v 위로 잰다
      const screenUv = uv ? ([uv[0], 1 - uv[1]] as const) : null;
      const play = this.scene.screens.get(id)?.playButtonShown() && screenUv && playButtonAt(screenUv[0], screenUv[1]);
      return { target: { kind: 'monitor', control: play ? 'play' : 'screen', side }, point: hit.point, screenUv };
    }
    const node = this.scene.nodes.object(id)?.node;
    if (!node) return null;
    const [x, y, z] = node.worldMatrix.clone().invert().transformPoint(hit.point);
    const control = monitorButtonAt(x / MONITOR.scale, y / MONITOR.scale, z / MONITOR.scale);
    return control ? { target: { kind: 'monitor', control, side }, point: hit.point, screenUv: null } : null;
  }

  /** 키캡·마우스 버튼을 누르거나 뗀다 */
  hold(target: HomeTarget, held: boolean): void {
    if (target.kind === 'key') this.object('keyboard')?.keyboard?.hold(target.mesh, held);
    else if (target.kind === 'mouse') this.object('mouse')?.mouse?.hold(target.mesh, held);
    else if (target.kind === 'handheld') this.scene.handheld.hold(target.control, held);
  }

  /** 선풍기를 켜고 끈다. 켜져 있는지 (선풍기가 없으면 null) */
  toggleFan(): boolean | null {
    return this.object('fan')?.fan?.toggle() ?? null;
  }

  /** 로봇을 누르면 눈을 깜빡인다 */
  blinkRobot(seconds: number): void {
    this.object('robot')?.robot?.blink(seconds);
  }

  /** 마우스를 잡은 곳 (월드) */
  grabMouse(point: Vec3): void {
    this.mouseGrab?.grab(point);
  }

  /** 화면 자리(NDC)로 잡은 마우스를 끈다. 옮겼으면 로파이 포인터도 따라간다 */
  dragMouse(x: number, y: number): boolean {
    const ray = this.rayAt(x, y);
    if (!ray || !this.mouseGrab) return false;
    this.scene.scene.updateWorld();
    if (!this.mouseGrab.drag(ray.origin.toTuple(), ray.direction.toTuple())) return false;
    const mouse = this.object('mouse')?.mouse;
    if (mouse) this.scene.lofi?.point(...slideToScreen(mouse.slide.x, mouse.slide.y));
    return true;
  }

  dropMouse(): void {
    this.mouseGrab?.drop();
  }

  /** 옆 모니터 화면 자리로 화면 속 포인터를 옮기고, 책상 마우스도 맞는 자리에 둔다 */
  pointLofi(screenUv: readonly [number, number]): void {
    const u = screenUv[0] * 2 - 1;
    const v = screenUv[1] * 2 - 1;
    this.scene.lofi?.point(u, v);
    this.object('mouse')?.mouse?.moveTo(...screenToSlide(u, v));
  }

  /**
   * 잡은 곳(월드)을 의자 기둥 축으로 조금 돌렸을 때 화면에서 가로로 움직이는 거리로 라디안당 픽셀을 구한다 (`frameWidth`는 그림 너비 px)
   */
  chairPixelsPerRadian(grabbed: Vec3, frameWidth: number): number {
    const chair = this.object('chair')?.chair;
    if (!chair) return 0;
    const step = 0.05;
    this.scene.scene.updateWorld();
    const pivot = chair.swivel.worldMatrix.transformPoint([0, 0, 0]);
    const axis = chair.swivel.worldMatrix.transformDirection([0, 0, 1]);
    const r: Vec3 = [grabbed[0] - pivot[0], grabbed[1] - pivot[1], grabbed[2] - pivot[2]];
    // −(r × axis) 쪽으로 `step`만큼
    const c: Vec3 = [r[1] * axis[2] - r[2] * axis[1], r[2] * axis[0] - r[0] * axis[2], r[0] * axis[1] - r[1] * axis[0]];
    const turned: Vec3 = [grabbed[0] - c[0] * step, grabbed[1] - c[1] * step, grabbed[2] - c[2] * step];
    const a = this.project(grabbed);
    const b = this.project(turned);
    return a && b ? (((b[0] - a[0]) / 2) * frameWidth) / step : 0;
  }

  /** 의자 돌림 목표를 누를 때 목표에서 가로로 `dx`px 끈 자리로. `still`(움직임 줄이기)이면 출렁임 없이 바로 */
  turnChair(start: number, dx: number, pixelsPerRadian: number, still: boolean): void {
    const turn = this.scene.chairTurn;
    turn.goal = dragSwivel(start, dx, pixelsPerRadian);
    if (still) {
      turn.x = turn.goal;
      turn.v = 0;
      this.object('chair')?.chair?.swivel.setRotation(0, 0, turn.x);
    }
  }

  /** 창 짝이 닫힘·끝까지 열림일 때 자리의 화면 px (그림 크기 `width`×`height`) */
  windowTrack(width: number, height: number): [readonly [number, number], readonly [number, number]] | null {
    const window = this.scene.nodes.room.window;
    this.scene.scene.updateWorld();
    const out: (readonly [number, number])[] = [];
    for (const local of window.track) {
      const p = this.project(window.root.worldMatrix.transformPoint(local.toTuple()));
      if (!p) return null;
      out.push([(p[0] * 0.5 + 0.5) * width, (0.5 - p[1] * 0.5) * height]);
    }
    return [out[0], out[1]];
  }
}
