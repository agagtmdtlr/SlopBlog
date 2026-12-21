import type { Group, Mesh } from 'three';
import { robotNodes } from '../look/robot';
import { homeThreeFind, homeThreeObject, syncHomeThreeNode } from './homeThree';

export {
  ROBOT,
  keyPivot,
  robotArmsGeometry,
  robotBlink,
  robotBodyGeometry,
  robotEyesGeometry,
  robotFootprint,
  robotKeyGeometry,
  robotLevels,
  robotPose,
  robotSwatchUv,
  shoulderPivot,
  type RobotPose,
  type RobotSwatch,
} from '../look/robot';

export interface DeskRobot {
  readonly group: Group;
  /** 몸통·두 팔·태엽 열쇠 메시 (제목 가림 그림을 그릴 때 쓴다, `titleMask.ts`) */
  readonly meshes: readonly Mesh[];
  /** 눌렀을 때 눈을 깜빡인다. 깜빡이는 중에 다시 불러도 처음부터 하지 않고, 움직임을 줄이면 하지 않는다 */
  blink(): void;
}

/**
 * 태엽 양철 로봇 (three 길). 모양·재질·걸음·눈빛은 `look/robot.ts`의 scene 노드 한 벌이고,
 * 그리기 직전에 시각으로 자세를 정해 three 객체에 옮긴다 (선풍기 날개처럼 장면 갱신 고리 없이).
 */
export function createDeskRobot(): DeskRobot {
  const nodes = robotNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const meshes = nodes.meshes.map((mesh) => homeThreeFind(mesh) as Mesh);
  const rig = homeThreeFind(nodes.moving[0]);
  const pose = () => {
    nodes.pose(performance.now() / 1000);
    for (const node of nodes.moving) syncHomeThreeNode(node);
    rig.updateMatrixWorld(true);
  };
  for (const mesh of meshes) mesh.onBeforeRender = pose;
  (homeThreeFind(nodes.eyes) as Mesh).onBeforeRender = () => {
    nodes.glow(performance.now() / 1000);
    pose();
  };
  return { group, meshes, blink: () => nodes.blink(performance.now() / 1000) };
}
