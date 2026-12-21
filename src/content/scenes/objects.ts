import type { Bounds, EditableObject, EditAction, EditObjectList, Vec3 } from '../../lib/editable';
import {
  SCENE_OBJECT_MAX,
  SCENE_SHAPES,
  isSceneShape,
  kindGroup,
  newSceneObject,
  nextObjectId,
  objectLabel,
  poseParam,
  propertyParams,
  propertyValues,
  splitPropertyKey,
  withProperties,
  type SceneObject,
  type SceneObjectBook,
  type SceneShape,
} from '../../lib/sceneFile';
import type { SceneTuning } from '.';

/** 오브젝트를 그리는 쪽 (`graphics/sceneLayer.ts`) */
export interface SceneObjectView {
  addObject(object: SceneObject): void;
  removeObject(id: string): void;
  setPose(id: string, pose: readonly number[]): void;
  /** 색·거칠기·금속성·모양 값을 지금 값으로 (모양 값이 바뀌었으면 모양을 다시 짓는다) */
  setLook(object: SceneObject): void;
  bounds(id: string): Bounds | null;
}

/** 복제한 것을 옆으로 비켜 놓는 거리 (월드) */
const DUPLICATE_OFFSET = 0.5;

/**
 * 씬의 놓인 오브젝트 (docs/content/scenes.md "오브젝트"). 자세 값은 튜닝 `objects` 페이지(오브젝트 id마다 칸 하나)에,
 * 이름·색·거칠기·금속성·모양 값은 `properties` 페이지(`<id>:<속성>` 칸)에, 종류는 `book`에 둔다.
 * 더하기·빼기는 두 페이지의 칸(`addParam`·`removeParam`)과 그림을 함께 바꾸고 되돌릴 수 있는 편집(`EditAction`)을 돌려준다.
 * 칸이 바뀌면 다음 저장(저장 단추)에 씬 파일로 들어간다. GPU·DOM에 의존하지 않는다.
 */
export class SceneObjects {
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly tuning: SceneTuning,
    private readonly book: SceneObjectBook,
    private readonly view: SceneObjectView,
    /** 오브젝트 목록이나 이름이 바뀌었을 때 (편집기 목록을 다시 그린다) */
    private readonly onListChanged: () => void = () => {},
  ) {
    for (const id of this.ids()) view.addObject(this.objectOf(id));
    // 편집기가 자세를 바꾸면 그림을 옮긴다 (배열은 제자리에서 고쳐 쓰므로 그대로 넘긴다)
    this.stops.push(tuning.onChange(({ key, value }) => view.setPose(key, value as number[]), 'objects'));
    // 속성을 바꾸면 재질·모양을 고치고, 이름이면 목록을 다시 그린다
    this.stops.push(
      tuning.onChange(({ key }) => {
        const found = splitPropertyKey(key);
        if (!found || !this.ids().includes(found.id)) return;
        if (found.name === 'label') this.onListChanged();
        else view.setLook(this.objectOf(found.id));
      }, 'properties'),
    );
  }

  /** 지금 놓인 오브젝트 id (목록 차례) */
  ids(): string[] {
    return Object.keys(this.tuning.page('objects').params);
  }

  /** 오브젝트 하나의 지금 값 (자세·속성) */
  objectOf(id: string): SceneObject {
    const kind = this.book.kind(id);
    if (!kind) throw new Error(`모르는 오브젝트 ${id}`);
    const pose = (this.tuning.values.objects as Record<string, number[]>)[id];
    return withProperties({ ...newSceneObject(kind, id), pose: [...pose] }, this.tuning.values.properties as Record<string, unknown>);
  }

  /** 편집기에 올릴 편집 대상 */
  editables(): EditableObject[] {
    return this.ids().map((id) => {
      const object = this.objectOf(id);
      const properties = Object.entries(propertyParams(object)).map(([key, param]) => ({ page: 'properties', key, label: param.label ?? key }));
      return {
        id,
        label: objectLabel(object),
        group: SCENE_SHAPES[object.kind].label,
        bounds: () => this.view.bounds(id),
        pose: { page: 'objects', key: id },
        properties,
      };
    });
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

  /** 놓고, 되돌리면 걷고, 다시 하면 그때 자세로 다시 놓는 편집 */
  private placed(object: SceneObject, label: string): { action: EditAction; id: string } {
    this.place(object);
    let kept = object;
    return {
      id: object.id,
      action: {
        label,
        undo: () => {
          if (this.ids().includes(object.id)) kept = this.take(object.id);
        },
        redo: () => {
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
      kinds: (Object.keys(SCENE_SHAPES) as SceneShape[]).map((id) => ({ id, label: SCENE_SHAPES[id].label, group: kindGroup(id) })),
      add: (kind, at) => {
        if (!isSceneShape(kind) || this.full()) return null;
        const object = newSceneObject(kind, nextObjectId(kind, this.book.ids()), at ?? center());
        return this.placed(object, `${SCENE_SHAPES[kind].label} 더하기`);
      },
      duplicate: (id) => {
        if (!this.ids().includes(id) || this.full()) return null;
        // 이름은 새 번호로 (같은 이름이 둘이면 목록에서 헷갈린다), 색·모양 값은 그대로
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

  dispose(): void {
    for (const stop of this.stops) stop();
  }
}
