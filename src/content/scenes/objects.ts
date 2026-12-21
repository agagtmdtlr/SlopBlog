import type { Bounds, EditableObject, EditAction, EditObjectList, Vec3 } from '../../lib/editable';
import {
  SCENE_OBJECT_MAX,
  SCENE_SHAPES,
  isSceneShape,
  newSceneObject,
  nextObjectId,
  objectLabel,
  poseParam,
  type SceneObject,
  type SceneObjectBook,
} from '../../lib/sceneFile';
import type { SceneTuning } from '.';

/** 오브젝트를 그리는 쪽 (`graphics/sceneLayer.ts`) */
export interface SceneObjectView {
  addObject(object: SceneObject): void;
  removeObject(id: string): void;
  setPose(id: string, pose: readonly number[]): void;
  bounds(id: string): Bounds | null;
}

/** 복제한 것을 옆으로 비켜 놓는 거리 (월드) */
const DUPLICATE_OFFSET = 0.5;

/**
 * 씬의 놓인 오브젝트 (docs/content/scenes.md "오브젝트"). 자세 값은 튜닝 `objects` 페이지(오브젝트 id마다 칸 하나)에 두고,
 * 종류·이름·색은 `book`에 둔다. 더하기·빼기는 튜닝 칸(`addParam`·`removeParam`)과 그림을 함께 바꾸고 되돌릴 수 있는 편집(`EditAction`)을 돌려준다.
 * 칸이 바뀌면 씬 파일에 저절로 저장된다. GPU·DOM에 의존하지 않는다.
 */
export class SceneObjects {
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly tuning: SceneTuning,
    private readonly book: SceneObjectBook,
    private readonly view: SceneObjectView,
    /** 오브젝트 목록이 바뀌었을 때 (편집기 목록을 다시 그린다) */
    private readonly onListChanged: () => void = () => {},
  ) {
    for (const id of this.ids()) view.addObject(book.object(id, this.poseOf(id)));
    // 편집기가 자세를 바꾸면 그림을 옮긴다 (배열은 제자리에서 고쳐 쓰므로 그대로 넘긴다)
    this.stops.push(tuning.onChange(({ key, value }) => view.setPose(key, value as number[]), 'objects'));
  }

  /** 지금 놓인 오브젝트 id (목록 차례) */
  ids(): string[] {
    return Object.keys(this.tuning.page('objects').params);
  }

  private poseOf(id: string): number[] {
    return (this.tuning.values.objects as Record<string, number[]>)[id];
  }

  /** 편집기에 올릴 편집 대상 */
  editables(): EditableObject[] {
    return this.ids().map((id) => {
      const meta = this.book.get(id)!;
      return { id, label: objectLabel(meta), group: SCENE_SHAPES[meta.kind].label, bounds: () => this.view.bounds(id), pose: { page: 'objects', key: id } };
    });
  }

  /** 오브젝트 하나를 놓는다 (튜닝 칸·그림) */
  private place(object: SceneObject): void {
    this.book.put(object);
    this.tuning.addParam('objects', object.id, poseParam(object), object.pose);
    this.view.addObject(this.book.object(object.id, this.poseOf(object.id)));
    this.onListChanged();
  }

  /** 오브젝트 하나를 걷는다. 걷기 전의 오브젝트(지금 자세)를 돌려준다 */
  private take(id: string): SceneObject {
    const object = this.book.object(id, this.poseOf(id));
    this.tuning.removeParam('objects', id);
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
      kinds: Object.entries(SCENE_SHAPES).map(([id, { label }]) => ({ id, label })),
      add: (kind, at) => {
        if (!isSceneShape(kind) || this.full()) return null;
        const object = newSceneObject(kind, nextObjectId(kind, this.book.ids()), at ?? center());
        return this.placed(object, `${SCENE_SHAPES[kind].label} 더하기`);
      },
      duplicate: (id) => {
        const meta = this.book.get(id);
        if (!meta || !this.ids().includes(id) || this.full()) return null;
        const pose = [...this.poseOf(id)];
        pose[0] += DUPLICATE_OFFSET;
        pose[2] += DUPLICATE_OFFSET;
        const { label: _label, ...rest } = meta;
        const object: SceneObject = { ...rest, id: nextObjectId(meta.kind, this.book.ids()), pose, color: [...meta.color] as [number, number, number] };
        return this.placed(object, `${objectLabel(meta)} 복제`);
      },
      remove: (id) => {
        if (!this.ids().includes(id)) return null;
        const label = objectLabel(this.book.get(id)!);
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
