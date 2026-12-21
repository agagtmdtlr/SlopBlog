import { circleGeometry, latheGeometry, type Geometry } from '../../../../lib/geometry';
import { buildGltfScene, parseGlb, readMaterials, type GltfMeshPart } from '../../../../lib/gltf';
import { Matrix4 } from '../../../../lib/math/matrix4';
import { quatFromEuler, quatMultiply, type Quat } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { Material, Mesh, Node, Scene, SkinnedMesh } from '../../../../lib/scene';
import { installShading, OUTLINE_MATERIAL, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import type { FrameView } from '../../../../runtime/frame';
import { BONES, MORPHS, SEAT_CONTACT, seatOrigin, type BoneName, type SausageActor } from '../../actor';
import { CHAIR_SWIVEL, CHAIR_TRIM, FLOOR_GAP, INK_RECEDE, inkPixels, PLATE_PROFILE, RIM_PROFILE, TABLE_Y } from '../../look';
import { TUNED } from '../../tuning';
import { CASING_MATERIAL, SAUSAGE_TYPES } from './sausageTypes';

/** 모델 바이트 둘 (캐릭터 `sausage/model`, 의자 `sausage/chair`) */
export interface SausageSources {
  readonly model: () => Promise<ArrayBuffer>;
  readonly chair: () => Promise<ArrayBuffer>;
}

/** 몸짓의 각을 뼈에 넣을 때 쓰는 기본 자세. `frame`은 뼈의 부모가 기본 자세에서 선 방향 */
interface BoneRest {
  bone: Node;
  name: BoneName;
  rest: Quat;
  frame: Quat;
  unframe: Quat;
}

/** 튜닝 색 이름 (`TUNED.<묶음>.<이름>`) */
type Paint = readonly [group: 'look' | 'chair' | 'stage', name: string];

const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/**
 * 소시지 방의 gpu 길 장면 (docs/content/sausage.md "두 그리기 길", 포팅 단계 6). three 길 `SausageLayer`와 같은 캐릭터·의자·접시를 짓는다:
 * 캐릭터는 뼈로 움직이는 메시(`SkinnedMesh`)와 셰이프 키(`MorphTargets`), 의자·접시는 공용 툰, 몸은 껍질 재질(`sausage.casing`),
 * 외곽선은 공용 외곽선 껍데기를 같은 지오메트리(캐릭터는 같은 뼈대)로 겹쳐 그린다. 자세는 콘텐츠가 `sync`로 넘긴다.
 */
export class SausageGpuScene {
  readonly scene = new Scene('sausage');
  readonly ready: Promise<void>;
  private readonly figure = new Node('figure');
  private swivel: Node | null = null;
  private readonly bones: BoneRest[] = [];
  private readonly morphed: { part: GltfMeshPart; index: readonly (number | undefined)[]; weights: number[] }[] = [];
  private readonly painted: { material: Material; key: string; paint: Paint }[] = [];
  private readonly outlines: Material[] = [];
  private disposed = false;

  constructor(
    private readonly render: RenderContext,
    sources: SausageSources,
    onError: (error: unknown) => void,
  ) {
    installShading(render);
    for (const type of SAUSAGE_TYPES) render.materials.register(type);
    this.buildStage();
    this.scene.add(this.figure);
    render.addScene(this.scene);
    this.ready = Promise.all([sources.model(), sources.chair()])
      .then(([model, chair]) => {
        if (this.disposed) return;
        this.adopt(model);
        this.adoptChair(chair);
      })
      .catch((error: unknown) => onError(error));
  }

  /** 지금 자세와 표정을 뼈와 셰이프 키에 옮긴다 */
  sync(actor: SausageActor): void {
    const wide = 1 / Math.sqrt(actor.stretch);
    const [x, y, z] = seatOrigin(actor.yaw);
    // 좌판에 닿은 자리를 붙박아 두고 늘어난다
    this.figure.setPosition(x, y + actor.lift + FLOOR_GAP + SEAT_CONTACT * (1 - actor.stretch), z);
    const turn = quatFromEuler(0, actor.yaw, 0);
    this.swivel?.setQuaternion(turn);
    this.figure.setQuaternion(turn).setScale(wide, actor.stretch, wide);
    for (const { bone, name, rest, frame, unframe } of this.bones) {
      const [ax, ay, az] = actor.boneAngle(name);
      // 캐릭터 축으로 돌린 뒤 뼈의 기본 자세를 얹는다
      bone.setQuaternion(quatMultiply(quatMultiply(quatMultiply(unframe, quatFromEuler(ax, ay, az)), frame), rest));
    }
    for (const { part, index, weights } of this.morphed) {
      index.forEach((at, i) => {
        if (at !== undefined) weights[at] = actor.morphs[MORPHS[i]];
      });
      part.morphs!.apply(weights);
    }
  }

  /** 프레임 값: 외곽선 굵기(캐릭터가 선 거리의 미터), 튜닝 색. `height`는 그리는 캔버스 높이 (픽셀) */
  update(view: FrameView, height: number): void {
    const thickness = inkPixels(TUNED.look.inkWidth, height, view.camera);
    for (const outline of this.outlines) outline.set('thickness', thickness);
    const look = TUNED.look;
    for (const { material, key } of this.painted) if (key === 'body') material.set('highlightSize', look.highlightSize).set('shadeEdge', look.shadeEdge);
    for (const { material, key, paint } of this.painted) material.set(key, [...(TUNED[paint[0]] as Record<string, readonly number[]>)[paint[1]]]);
  }

  dispose(): void {
    this.disposed = true;
    this.render.removeScene(this.scene);
  }

  // ---------- 재질 ----------

  /** 튜닝 색을 따라가는 재질 값 하나를 걸어 둔다 */
  private paint(material: Material, key: string, paint: Paint): Material {
    this.painted.push({ material, key, paint });
    material.set(key, [...(TUNED[paint[0]] as Record<string, readonly number[]>)[paint[1]]]);
    return material;
  }

  /** 음영 없이 한 색 */
  private flat(paint: Paint): Material {
    return this.paint(new Material(TOON_MATERIAL.name, { shadeLevels: [1, 1, 1], rim: 0 }, `sausage ${paint[1]}`), 'color', paint);
  }

  private shaded(paint: Paint, shadeLevels: readonly [number, number, number] = [1, 0.88, 0.82]): Material {
    return this.paint(new Material(TOON_MATERIAL.name, { shadeEdges: [0.1, -0.5], shadeLevels, rim: 0 }, `sausage ${paint[1]}`), 'color', paint);
  }

  /** 외곽선 껍데기 재질 (뒤로 물린다) */
  private outline(paint: Paint): Material {
    const material = new Material(OUTLINE_MATERIAL.name, { recede: INK_RECEDE, thickness: 1 }, `sausage ${paint[0]} ink`).define('RECEDE', true);
    this.outlines.push(material);
    return this.paint(material, 'ink', paint);
  }

  // ---------- 접시 ----------

  private buildStage(): void {
    const points = (profile: readonly (readonly [number, number])[]) => profile.map(([r, y]) => [r, y] as [number, number]).reverse();
    const plate = latheGeometry({ points: points(PLATE_PROFILE), segments: 96 });
    const rim = latheGeometry({ points: points(RIM_PROFILE), segments: 96 });
    const disc = circleGeometry({ radius: 1, segments: 64 }).rotateX(-Math.PI / 2);
    const table = new Mesh(disc, this.flat(['stage', 'tableShadow']), 'table shadow');
    table.setScale(0.93).setPosition(0.03, TABLE_Y, 0.03);
    const shadow = new Mesh(disc, this.flat(['stage', 'plateShadow']), 'plate shadow');
    shadow.setPosition(0, 0.002, 0);
    const spot = new Node('spot').add(shadow).setScale(0.53, 1, 0.5);
    const ring = new Mesh(rim, this.flat(['stage', 'rim']), 'rim');
    const ink = this.outline(['look', 'ink']);
    this.scene.add(table, new Mesh(plate, this.shaded(['stage', 'plate']), 'plate'), new Mesh(plate, ink, 'plate ink'), ring, spot);
  }

  // ---------- 의자 ----------

  /** 의자: 재질을 이름으로 툰 재질에 잇고, 얇은 부품이 아니면 외곽선 껍데기를 더한다 */
  private adoptChair(buffer: ArrayBuffer): void {
    const doc = parseGlb(buffer);
    const names = readMaterials(doc).map((m) => m.name);
    const paints: Record<string, Material> = {
      Chair_White: this.shaded(['chair', 'white']),
      Chair_Black: this.shaded(['chair', 'black'], [1, 0.72, 0.64]),
      Chair_Plastic: this.shaded(['chair', 'plastic'], [1, 0.74, 0.66]),
      Chair_Steel: this.shaded(['chair', 'steel']),
      Chair_Line: this.flat(['chair', 'stitch']),
    };
    const ink = this.outline(['chair', 'ink']);
    const model = buildGltfScene(doc, (index) => {
      const paint = paints[names[index]];
      if (!paint) throw new Error(`의자 모델에 모르는 재질이 있습니다: ${names[index]} (sausageGpuScene.ts)`);
      return paint;
    }, 'chair');
    for (const { mesh } of model.parts) {
      if (mesh.parent?.name !== CHAIR_TRIM) mesh.parent?.add(new Mesh(mesh.geometry, ink, `${mesh.name} ink`));
    }
    model.root.traverse((node) => {
      if (node.name === CHAIR_SWIVEL) this.swivel = node;
    });
    model.root.setPosition(0, FLOOR_GAP, 0);
    this.scene.add(model.root);
  }

  // ---------- 캐릭터 ----------

  /** glTF 재질을 이름으로 툰 재질에 잇고 외곽선 껍데기를 더한다 */
  private adopt(buffer: ArrayBuffer): void {
    const doc = parseGlb(buffer);
    const names = readMaterials(doc).map((m) => m.name);
    const skin = new Material(CASING_MATERIAL.name, {}, 'sausage casing');
    for (const key of ['body', 'shade', 'highlight'] as const) this.paint(skin, key, ['look', key]);
    skin.set('highlightSize', TUNED.look.highlightSize).set('shadeEdge', TUNED.look.shadeEdge);
    const paints: Record<string, Material> = {
      Body_Pink: skin,
      Peel_Red: this.shaded(['look', 'peel']),
      Clip_Silver: this.shaded(['look', 'clip']),
      Knot_Inside: this.flat(['look', 'knotInside']),
      Blush_Pink: this.flat(['look', 'blush']),
      Eye_Dark: this.flat(['look', 'eye']),
      Mouth_Inside: this.flat(['look', 'mouth']),
      Tongue: this.flat(['look', 'tongue']),
      Fang_White: this.flat(['look', 'fang']),
      Line_Dark: this.flat(['look', 'ink']),
    };
    /** 외곽선을 두르는 부위 (띠와 얼굴은 제 선이 있다) */
    const outlined = new Set(['Body_Pink', 'Clip_Silver', 'Knot_Inside']);
    const ink = this.outline(['look', 'ink']);
    const model = buildGltfScene(doc, (index) => {
      const paint = paints[names[index]];
      if (!paint) throw new Error(`소시지 모델에 모르는 재질이 있습니다: ${names[index]} (sausageGpuScene.ts)`);
      return paint;
    }, 'sausage');
    model.root.updateWorld();
    const inverse = new Matrix4().copy(model.root.worldMatrix).invert();
    const seen = new Set<Node>();
    for (const { mesh } of model.parts) {
      if (!(mesh instanceof SkinnedMesh)) continue;
      for (const bone of mesh.skeleton.bones) {
        const name = BONES.find((b) => b.replace('.', '') === bone.name.replace('.', ''));
        if (!name || seen.has(bone) || !bone.parent) continue;
        seen.add(bone);
        const frame = new Matrix4().multiplyMatrices(inverse, bone.parent.worldMatrix).decompose().quaternion;
        this.bones.push({ bone, name, rest: [...bone.quaternion] as Quat, frame, unframe: conjugate(frame) });
      }
    }
    for (const part of model.parts) {
      const { mesh, morphs } = part;
      const material = names[part.material];
      if (material === 'Body_Pink') keepRestHeight(mesh.geometry, morphs?.restPosition);
      if (morphs) this.morphed.push({ part, index: MORPHS.map((m) => indexOf(morphs.names, m)), weights: morphs.influences });
      if (outlined.has(material) && mesh instanceof SkinnedMesh) {
        const hull = new SkinnedMesh(mesh.geometry, ink, mesh.skeleton, `${mesh.name} ink`);
        mesh.parent?.add(hull);
      }
    }
    this.figure.add(model.root);
  }
}

const indexOf = (names: readonly string[], name: string): number | undefined => {
  const at = names.indexOf(name);
  return at < 0 ? undefined : at;
};

/** 기본 자세의 높이를 `uv1.x`에 둔다 (껍질의 하이라이트를 머리에만 둘 때 읽는다, 셰이프 키가 자리를 고쳐 써도 그대로) */
function keepRestHeight(geometry: Geometry, rest0?: ArrayLike<number>): void {
  if (geometry.hasAttribute('uv1')) return;
  const position = rest0 ?? (geometry.attribute('position').array as ArrayLike<number>);
  const count = position.length / 3;
  const rest = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) rest[i * 2] = position[i * 3 + 1];
  geometry.setAttribute('uv1', rest, 2);
}
