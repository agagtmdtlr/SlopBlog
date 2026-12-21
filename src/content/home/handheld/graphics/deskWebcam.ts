import type { Group, Mesh } from 'three';
import { webcamNodes } from '../look/webcam';
import { homeThreeFind, homeThreeObject, syncHomeThreeUnlit } from './homeThree';

export { WEBCAM, ballCenterZ, ledLevel, ledPosition, webcamGeometry, webcamHeight, webcamSwatchUv, type WebcamSwatch } from '../look/webcam';

export interface DeskWebcam {
  readonly group: Group;
}

/**
 * 공 모양 웹캠 (three 길). 모양·재질·표시등 깜빡임은 `look/webcam.ts`의 scene 노드 한 벌이고,
 * 표시등은 그리기 직전에 시각으로 밝기를 정해 three 재질에 옮긴다 (선풍기 날개처럼 장면 갱신 고리 없이).
 */
export function createDeskWebcam(): DeskWebcam {
  const nodes = webcamNodes();
  const group = homeThreeObject(nodes.group) as Group;
  const led = homeThreeFind(nodes.led) as Mesh;
  led.onBeforeRender = () => {
    nodes.blink(performance.now() / 1000);
    syncHomeThreeUnlit(nodes.led.material);
  };
  return { group };
}
