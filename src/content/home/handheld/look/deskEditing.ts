import type { Bounds, EditableObject } from '../../../../lib/editable';
import { Box3, Matrix4, type Ray } from '../../../../lib/math';
import { intersectMeshes, Mesh, type Node } from '../../../../lib/scene';
import { editableObjects, followTuning, type Kinds } from '../../../../lib/sceneObjects';
import { deskSpace, roomSpace, wallSpace, windowWallSpace } from '../deskLayout';
import { HOME_TUNING } from '../tuning';
import type { DeskSceneNodes } from './deskNodes';
import { spaceMatrix, type DeskSpaceName } from './deskSpaces';

/** 장패드 위에 놓이면 두께만큼 들리는 종류: 장패드를 옮기면 다시 놓는다 */
export const ON_MAT_KINDS: ReadonlySet<string> = new Set(['keyboard', 'mug', 'phone', 'pencilCup', 'pencil', 'eraser', 'powerStrip', 'gamepad', 'stickyPads', 'diary']);
/** 다이어리 표지 위에 놓이면 표지 윗면 높이로 들리는 종류: 다이어리를 옮기면 다시 놓는다 */
export const ON_DIARY_KINDS: ReadonlySet<string> = new Set(['pencil', 'eraser']);

/** 메인 방 편집 (gpu 길 편집기 창구, docs/plans/webgpuPort/homePort.md H7c) */
export interface DeskEditing {
  /** 편집기에 올릴 소품과 책상 (three 길 `graphics/deskScene.ts`의 `editables`와 같은 id·놓이는 곳) */
  readonly editables: readonly EditableObject[];
  /** 광선이 닿는 편집 대상 id를 가까운 것부터 `limit`개까지 */
  pick(ray: Ray, limit: number): string[];
  /** 배치 값이 바뀌면(편집기) 소품을 다시 놓는다. 떼는 함수를 돌려준다 */
  follow(): () => void;
}

/**
 * 메인 방 장면 트리의 편집 창구 (three 없음): 편집 대상 목록, 고르기, 배치 값 따라가기.
 * 놓이는 판은 눕힌 판(`root`) · 공간 표의 바탕이고, 고르기 상자는 소품 제 방향(크기는 뺀) 좌표로 잰다 (three 길과 같은 셈).
 */
export function deskEditing(nodes: DeskSceneNodes): DeskEditing {
  const frame = (space: DeskSpaceName) => {
    const basis = spaceMatrix(space, nodes.floorZ);
    return () => {
      nodes.root.updateWorld();
      return Array.from(nodes.root.worldMatrix.clone().multiply(basis).elements);
    };
  };
  const spaces = { desk: deskSpace(frame('desk')), room: roomSpace(frame('room')), wall: wallSpace(frame('wall')), windowWall: windowWallSpace(frame('windowWall')) };
  const kinds = Object.fromEntries(
    Object.entries(nodes.kinds).map(([kind, def]) => [kind, { ...def, bounds: (object: { node: Node }) => nodeBounds(nodes.root, object.node) }]),
  ) as unknown as Kinds;
  const editables: EditableObject[] = [
    ...editableObjects(nodes.objects, { kinds, spaces, page: 'objects', group: '책상 소품', materialsPage: 'materials' }),
    { id: 'desk', label: '책상', group: '바닥', bounds: () => nodeBounds(nodes.root, nodes.desk) },
  ];
  const roots = new Map<string, Node>([...nodes.objects.map((o): [string, Node] => [o.id, o.instance.node]), ['desk', nodes.desk]]);
  const ids = new Set(editables.map((o) => o.id));
  return {
    editables,
    pick(ray, limit) {
      nodes.root.updateWorld();
      const hits: { id: string; distance: number }[] = [];
      for (const [id, root] of roots) {
        if (!ids.has(id)) continue;
        const hit = intersectMeshes(ray, visibleMeshes(root));
        if (hit) hits.push({ id, distance: hit.distance });
      }
      return hits
        .sort((a, b) => a.distance - b.distance)
        .slice(0, limit)
        .map((h) => h.id);
    },
    follow: () =>
      followTuning(HOME_TUNING, 'objects', nodes.objects, kinds, ({ id }) => {
        const kind = nodes.object(id)?.kind;
        // 장패드·다이어리 위에 얹힐 수 있는 것을 다시 놓는다
        const on = kind === 'deskMat' ? ON_MAT_KINDS : kind === 'diary' ? ON_DIARY_KINDS : null;
        if (on) for (const o of nodes.objects) if (on.has(o.instance.kind)) kinds[o.instance.kind].place(o.instance, o.spot);
        // 디스크 무더기는 잡지·게임기에 걸쳐 쌓인다
        if (kind === 'magazine' || kind === 'handheld') for (const o of nodes.objects) if (o.instance.discs) kinds.discs.place(o.instance, o.spot);
      }),
  };
}

/** 그려지는 메시 (고르지 않는 효과는 뺀다: `userData.pickable === false`) */
function visibleMeshes(root: Node): Mesh[] {
  const out: Mesh[] = [];
  root.traverseVisible((node) => {
    if (node instanceof Mesh && node.userData.pickable !== false) out.push(node);
  });
  return out;
}

/** 편집기 고르기 상자: 무리 제 방향(크기는 뺀 자리·회전) 좌표의 상자 (three 길 `deskScene.ts`의 `createBounds`와 같은 셈) */
export function nodeBounds(top: Node, object: Node): Bounds | null {
  if (!object.visible) return null;
  top.updateWorld();
  const { position, quaternion } = object.worldMatrix.decompose();
  const own = new Matrix4().compose(position, quaternion, [1, 1, 1]);
  const from = own.clone().invert();
  const box = new Box3();
  for (const mesh of visibleMeshes(object)) box.union(mesh.geometry.boundingBox.clone().applyMatrix4(from.clone().multiply(mesh.worldMatrix)));
  return box.isEmpty() ? null : { min: box.min.toTuple(), max: box.max.toTuple(), matrix: Array.from(own.elements) };
}
