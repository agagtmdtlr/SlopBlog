import type { Bounds, EditableObject, EditAction, EditMaterials, EditObjectList, Vec3 } from '../../lib/editable';
import {
  DEFAULT_MATERIAL,
  MODEL_MATERIAL,
  SCENE_OBJECT_MAX,
  SCENE_SHAPES,
  MATERIAL_MAX,
  defaultMaterial,
  isPropShape,
  isSceneShape,
  kindGroup,
  materialFromValues,
  materialIdsOf,
  materialParams,
  materialValues,
  newModelObject,
  newSceneObject,
  nextMaterialId,
  nextObjectId,
  objectLabel,
  poseParam,
  propMaterial,
  propertyKey,
  propertyParams,
  propertyValues,
  splitMaterialKey,
  splitPropertyKey,
  withProperties,
  type SceneMaterial,
  type SceneObject,
  type SceneObjectBook,
  type SceneShape,
} from '../../lib/sceneFile';
import { assetIdsOfKind } from '../../lib/assets/assetUrl';
import { MATERIAL_PRESETS } from '../../lib/shading/materialPresets';
import type { SceneTuning } from '.';

/** 오브젝트를 그리는 쪽 (three 길 `graphics/sceneLayer.ts`, gpu 길 `graphics/gpu/sceneGpuScene.ts`) */
export interface SceneObjectView {
  addObject(object: SceneObject): void;
  removeObject(id: string): void;
  setPose(id: string, pose: readonly number[]): void;
  /** 쓰는 재질이나 모양 값이 바뀌었을 때 (재질을 갈아 끼우거나 모양을 다시 짓는다) */
  setLook(object: SceneObject): void;
  /** 씬 재질을 만들거나 값을 고친다 */
  setMaterial(material: SceneMaterial): void;
  /** 쓰는 메쉬가 없는 씬 재질을 버린다 */
  removeMaterial(id: string): void;
  bounds(id: string): Bounds | null;
}

/** "＋ 추가" 목록에서 모델 파일 종류의 값 (`model:<리소스 이름>`) */
const MODEL_KIND = 'model:';

/** 복제한 것을 옆으로 비켜 놓는 거리 (월드) */
const DUPLICATE_OFFSET = 0.5;

/** 선형 RGB 성분 → sRGB (재질 프리셋은 선형, 씬 재질 칸은 sRGB) */
const linearToSrgb = (c: number): number => Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 1000) / 1000;

/**
 * 씬의 놓인 오브젝트(메쉬)와 재질 (docs/content/scenes.md "오브젝트", "재질"). 자세 값은 튜닝 `objects` 페이지(오브젝트 id마다 칸 하나)에,
 * 이름·쓰는 재질·모양 값은 `properties` 페이지(`<id>:<속성>` 칸)에, 재질 값은 `materials` 페이지(`<재질 id>:<값>` 칸)에, 종류는 `book`에 둔다.
 * 더하기·빼기는 칸(`addParam`·`removeParam`)과 그림을 함께 바꾸고 되돌릴 수 있는 편집(`EditAction`)을 돌려준다.
 * 칸이 바뀌면 다음 저장(저장 단추)에 씬 파일로 들어간다. GPU·DOM에 의존하지 않는다.
 */
export class SceneObjects {
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly tuning: SceneTuning,
    private readonly book: SceneObjectBook,
    private readonly view: SceneObjectView,
    /** 오브젝트·재질 목록이나 이름, 재질을 쓰는 메쉬가 바뀌었을 때 (편집기 목록을 다시 그린다) */
    private readonly onListChanged: () => void = () => {},
    /** 더할 수 있는 모델 파일의 리소스 이름 (기본: 리소스 목록의 모델) */
    private readonly models: () => readonly string[] = () => assetIdsOfKind('model'),
  ) {
    for (const id of this.materialIds()) view.setMaterial(this.materialOf(id));
    for (const id of this.ids()) view.addObject(this.objectOf(id));
    // 편집기가 자세를 바꾸면 그림을 옮긴다 (배열은 제자리에서 고쳐 쓰므로 그대로 넘긴다)
    this.stops.push(tuning.onChange(({ key, value }) => view.setPose(key, value as number[]), 'objects'));
    // 속성: 이름이면 목록을, 재질·모양 값이면 그림을 고친다 (재질을 바꾸면 쓰는 메쉬 수도 바뀐다)
    this.stops.push(
      tuning.onChange(({ key }) => {
        const found = splitPropertyKey(key);
        if (!found || !this.ids().includes(found.id)) return;
        if (found.name !== 'label') view.setLook(this.objectOf(found.id));
        if (found.name === 'label' || found.name === 'material') this.onListChanged();
      }, 'properties'),
    );
    // 재질 값: 그림 재질의 값을 고치고, 이름이면 목록을 다시 그린다
    this.stops.push(
      tuning.onChange(({ key }) => {
        const found = splitMaterialKey(key);
        if (!found || !this.materialIds().includes(found.id)) return;
        if (found.name === 'label') this.onListChanged();
        else view.setMaterial(this.materialOf(found.id));
      }, 'materials'),
    );
  }

  /** 지금 놓인 오브젝트 id (목록 차례) */
  ids(): string[] {
    return Object.keys(this.tuning.page('objects').params);
  }

  /** 지금 있는 재질 id (목록 차례, 기본 재질이 앞) */
  materialIds(): string[] {
    return materialIdsOf(this.tuning.page('materials').params);
  }

  /** 오브젝트 하나의 지금 값 (자세·속성) */
  objectOf(id: string): SceneObject {
    const fresh = this.book.fresh(id);
    if (!fresh) throw new Error(`모르는 오브젝트 ${id}`);
    const pose = (this.tuning.values.objects as Record<string, number[]>)[id];
    return withProperties({ ...fresh, pose: [...pose] }, this.tuning.values.properties as Record<string, unknown>);
  }

  /** 재질 하나의 지금 값 */
  materialOf(id: string): SceneMaterial {
    return materialFromValues(id, this.tuning.values.materials as Record<string, unknown>);
  }

  /** 그 재질을 쓰는 메쉬 수 */
  users(material: string): number {
    const values = this.tuning.values.properties as Record<string, unknown>;
    return this.ids().filter((id) => values[propertyKey(id, 'material')] === material).length;
  }

  /** 편집기에 올릴 편집 대상 */
  editables(): EditableObject[] {
    return this.ids().map((id) => {
      const object = this.objectOf(id);
      const params = propertyParams(object);
      const materialKey = propertyKey(id, 'material');
      const properties = Object.entries(params)
        .filter(([key]) => key !== materialKey)
        .map(([key, param]) => ({ page: 'properties', key, label: param.label ?? key }));
      return {
        id,
        label: objectLabel(object),
        group: SCENE_SHAPES[object.kind].label,
        bounds: () => this.view.bounds(id),
        pose: { page: 'objects', key: id },
        properties,
        material: {
          page: 'properties',
          key: materialKey,
          label: params[materialKey].help ?? '재질',
          // 모델 파일은 모델에 든 재질(그림 포함)도 고를 수 있다
          ...(object.kind === 'model' ? { extra: [{ id: MODEL_MATERIAL, label: '모델에 든 재질' }] } : {}),
        },
      };
    });
  }

  /** 재질 하나를 둔다 (튜닝 칸·그림 재질) */
  private placeMaterial(material: SceneMaterial): void {
    const values = materialValues(material);
    for (const [key, param] of Object.entries(materialParams(material))) this.tuning.addParam('materials', key, param, values[key]);
    this.view.setMaterial(material);
    this.onListChanged();
  }

  /** 재질 하나를 걷는다. 걷기 전의 값을 돌려준다 */
  private takeMaterial(id: string): SceneMaterial {
    const material = this.materialOf(id);
    for (const key of Object.keys(materialParams(material))) this.tuning.removeParam('materials', key);
    this.view.removeMaterial(id);
    this.onListChanged();
    return material;
  }

  /** 오브젝트 하나를 놓는다 (튜닝 칸·그림) */
  private place(object: SceneObject): void {
    this.book.put(object);
    this.tuning.addParam('objects', object.id, poseParam(object), object.pose);
    const values = propertyValues(object);
    for (const [key, param] of Object.entries(propertyParams(object))) this.tuning.addParam('properties', key, param, values[key]);
    this.view.addObject(this.objectOf(object.id));
    this.onListChanged();
  }

  /** 오브젝트 하나를 걷는다. 걷기 전의 오브젝트(지금 자세·속성)를 돌려준다 */
  private take(id: string): SceneObject {
    const object = this.objectOf(id);
    this.tuning.removeParam('objects', id);
    for (const key of Object.keys(propertyParams(object))) this.tuning.removeParam('properties', key);
    this.view.removeObject(id);
    this.onListChanged();
    return object;
  }

  /**
   * 놓고, 되돌리면 걷고, 다시 하면 그때 자세로 다시 놓는 편집. `material`이 있으면 그 재질(소품의 제 색 재질)을 먼저 두고,
   * 되돌릴 때 아무도 안 쓰면 함께 걷는다
   */
  private placed(object: SceneObject, label: string, material?: SceneMaterial): { action: EditAction; id: string } {
    let keptMaterial = material;
    if (material) this.placeMaterial(material);
    this.place(object);
    let kept = object;
    return {
      id: object.id,
      action: {
        label,
        undo: () => {
          if (this.ids().includes(object.id)) kept = this.take(object.id);
          if (keptMaterial && this.materialIds().includes(keptMaterial.id) && this.users(keptMaterial.id) === 0) keptMaterial = this.takeMaterial(keptMaterial.id);
        },
        redo: () => {
          if (keptMaterial && !this.materialIds().includes(keptMaterial.id)) this.placeMaterial(keptMaterial);
          if (!this.ids().includes(object.id)) this.place(kept);
        },
      },
    };
  }

  private full(): boolean {
    return this.ids().length >= SCENE_OBJECT_MAX;
  }

  /** 편집기의 더하기·복제·빼기 창구. `center()`는 새 오브젝트를 놓을 바닥 점이다 */
  list(center: () => Vec3): EditObjectList {
    return {
      kinds: [
        ...(Object.keys(SCENE_SHAPES) as SceneShape[]).filter((id) => id !== 'model').map((id) => ({ id, label: SCENE_SHAPES[id].label, group: kindGroup(id) })),
        ...this.models().map((asset) => ({ id: `${MODEL_KIND}${asset}`, label: asset, group: kindGroup('model') })),
      ],
      add: (kind, at) => {
        if (this.full()) return null;
        // 모델 파일: 모델에 든 재질로 시작한다
        if (kind.startsWith(MODEL_KIND)) {
          const asset = kind.slice(MODEL_KIND.length);
          if (!this.models().includes(asset)) return null;
          return this.placed(newModelObject(asset, nextObjectId('model', this.book.ids()), at ?? center()), `모델 ${asset} 더하기`);
        }
        if (!isSceneShape(kind) || kind === 'model') return null;
        // 기본 도형은 기본 재질, 공용 소품은 그 종류의 제 색 재질 (없으면 이때 만든다)
        const own = isPropShape(kind) ? propMaterial(kind) : null;
        const object = newSceneObject(kind, nextObjectId(kind, this.book.ids()), at ?? center(), own?.id ?? DEFAULT_MATERIAL);
        const create = own && !this.materialIds().includes(own.id) ? own : undefined;
        return this.placed(object, `${SCENE_SHAPES[kind].label} 더하기`, create);
      },
      duplicate: (id) => {
        if (!this.ids().includes(id) || this.full()) return null;
        // 이름은 새 번호로 (같은 이름이 둘이면 목록에서 헷갈린다), 재질·모양 값은 그대로
        const { label: _label, ...source } = this.objectOf(id);
        const pose = [...source.pose];
        pose[0] += DUPLICATE_OFFSET;
        pose[2] += DUPLICATE_OFFSET;
        const object: SceneObject = { ...source, id: nextObjectId(source.kind, this.book.ids()), pose };
        return this.placed(object, `${objectLabel(this.objectOf(id))} 복제`);
      },
      remove: (id) => {
        if (!this.ids().includes(id)) return null;
        const label = objectLabel(this.objectOf(id));
        let kept = this.take(id);
        return {
          action: {
            label: `${label} 지우기`,
            undo: () => {
              if (!this.ids().includes(id)) this.place(kept);
            },
            redo: () => {
              if (this.ids().includes(id)) kept = this.take(id);
            },
          },
        };
      },
    };
  }

  /** 편집기의 재질 창구: 목록, 재질 칸, 새 재질(프리셋·복사), 안 쓰는 재질 지우기 */
  materials(): EditMaterials {
    return {
      presets: Object.entries(MATERIAL_PRESETS).map(([id, { label }]) => ({ id, label })),
      list: () => this.materialIds().map((id) => ({ id, label: this.materialOf(id).label, users: this.users(id), fixed: id === DEFAULT_MATERIAL })),
      fields: (id) =>
        this.materialIds().includes(id) ? Object.entries(materialParams(this.materialOf(id))).map(([key, param]) => ({ page: 'materials', key, label: param.label ?? key })) : [],
      add: ({ preset, copy }) => {
        const ids = this.materialIds();
        if (ids.length >= MATERIAL_MAX) return null;
        const id = nextMaterialId(ids);
        const found = preset !== undefined && Object.hasOwn(MATERIAL_PRESETS, preset) ? MATERIAL_PRESETS[preset as keyof typeof MATERIAL_PRESETS] : null;
        const material: SceneMaterial = found
          ? { id, label: found.label, color: found.baseColor.map(linearToSrgb) as [number, number, number], roughness: found.roughness, metalness: found.metallic }
          : copy && ids.includes(copy)
            ? { ...this.materialOf(copy), id, label: `${this.materialOf(copy).label} 복사`.slice(0, 40) }
            : { ...defaultMaterial(), id, label: '새 재질' };
        this.placeMaterial(material);
        let kept = material;
        return {
          id,
          action: {
            label: `재질 ${material.label} 만들기`,
            undo: () => {
              if (this.materialIds().includes(id) && this.users(id) === 0) kept = this.takeMaterial(id);
            },
            redo: () => {
              if (!this.materialIds().includes(id)) this.placeMaterial(kept);
            },
          },
        };
      },
      removeUnused: () => {
        const unused = this.materialIds().filter((id) => id !== DEFAULT_MATERIAL && this.users(id) === 0);
        if (unused.length === 0) return null;
        let kept = unused.map((id) => this.takeMaterial(id));
        return {
          count: unused.length,
          action: {
            label: `안 쓰는 재질 ${unused.length}개 지우기`,
            undo: () => {
              for (const material of kept) if (!this.materialIds().includes(material.id)) this.placeMaterial(material);
            },
            redo: () => {
              kept = unused.filter((id) => this.materialIds().includes(id) && this.users(id) === 0).map((id) => this.takeMaterial(id));
            },
          },
        };
      },
    };
  }

  dispose(): void {
    for (const stop of this.stops) stop();
  }
}
