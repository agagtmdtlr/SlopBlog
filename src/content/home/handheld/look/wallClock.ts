import { boxGeometry, circleGeometry, mergeGeometries, planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { FRAME, frameGeometry, frameMesh } from './frames';
import { finishMaterial, textureOf } from './studentDesk';

/**
 * 작은 포스터 옆에 건 네모난 벽시계 (2026-12-25 사용자 요청: 방 개선 작업의 두 번째 레퍼런스 이미지).
 * 액자(`frames.ts`)와 같은 나무 테에 크림색 숫자판이고, 시침·분침이 기기 시각을 가리킨다. 초침은 없어 분이 바뀔 때만 다시 그린다. 상표 없음, 리소스 없음.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 시계 가운데 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 뒤 벽 자리(`wall`)에 놓는다. 그리기 셋(테, 숫자판, 바늘 둘을 한 재질로)이다.
 */
export const WALL_CLOCK = {
  /** 숫자판 한 변 (약 15cm)과 그림 크기 (px) */
  face: 1.62,
  canvas: 320,
  /** 바늘 [길이, 폭]: 시침, 분침 */
  hour: [0.44, 0.06] as const,
  minute: [0.66, 0.042] as const,
  /** 방 빛 배율 */
  fill: 2.4,
} as const;

/** 시각 → 바늘 각 (rad, 12시에서 시계 방향) */
export function clockHands(time: Date): { hour: number; minute: number } {
  const minutes = time.getMinutes();
  return { hour: (((time.getHours() % 12) + minutes / 60) / 12) * Math.PI * 2, minute: (minutes / 60) * Math.PI * 2 };
}

export interface WallClockNodes {
  readonly group: Node;
  /** 바늘을 시각에 맞춘다. 움직였으면 true */
  update(time: Date): boolean;
}

/** 숫자판 그림: 크림 바탕, 분 눈금, 숫자 1~12 */
export function drawClockFace(): HTMLCanvasElement {
  const S = WALL_CLOCK.canvas;
  const canvas = newCanvas(S);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, S, S);
  const shade = g.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.72);
  shade.addColorStop(0, 'rgba(120, 90, 50, 0)');
  shade.addColorStop(1, 'rgba(120, 90, 50, 0.3)');
  g.fillStyle = shade;
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#2a2420';
  for (let i = 0; i < 60; i++) {
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate((i / 60) * Math.PI * 2);
    const [w, h] = i % 5 ? [2, 7] : [5, 13];
    g.fillRect(-w / 2, -S * 0.455, w, h);
    g.restore();
  }
  g.font = `700 ${Math.round(S * 0.115)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(String(i), S / 2 + Math.sin(a) * S * 0.345, S / 2 - Math.cos(a) * S * 0.345);
  }
  return canvas;
}

/** 바늘 하나: 축(원점)에서 위로 뻗고 뒤로 조금 나온다 */
function handGeometry([length, width]: readonly [number, number], z: number, hub = 0): Geometry {
  const tail = length * 0.18;
  const bar = boxGeometry({ width, height: length + tail, depth: 0.012 });
  bar.translate(0, (length - tail) / 2, z);
  if (!hub) return bar;
  const cap = circleGeometry({ radius: hub, segments: 16 });
  cap.translate(0, 0, z + 0.012);
  return mergeGeometries([bar.toNonIndexed(), cap.toNonIndexed()]);
}

/** 네모난 벽시계 (scene 노드) */
export function wallClockNodes(): WallClockNodes {
  const { face, hour, minute, fill } = WALL_CLOCK;
  const dial = planeGeometry({ width: face, height: face });
  dial.translate(0, 0, FRAME.art);
  const paper = finishMaterial({ map: textureOf(drawClockFace()), roughness: 0.5, surface: SURFACE_KINDS.paper, boost: 1, fill });
  const ink = finishMaterial({ color: 0x1d1a18, roughness: 0.4, boost: 1, fill });
  const group = new Node('wallClock');
  const plate = new Mesh(dial, paper, 'clock face');
  plate.receiveShadow = true;
  const hourHand = new Mesh(handGeometry(hour, FRAME.art + 0.025), ink, 'hour hand');
  const minuteHand = new Mesh(handGeometry(minute, FRAME.art + 0.045, 0.06), ink, 'minute hand');
  group.add(plate, hourHand, minuteHand, frameMesh(frameGeometry(face, face)));
  let shown = -1;
  const update = (time: Date): boolean => {
    const at = time.getHours() * 60 + time.getMinutes();
    if (at === shown) return false;
    shown = at;
    const turn = clockHands(time);
    hourHand.setRotation(0, 0, -turn.hour);
    minuteHand.setRotation(0, 0, -turn.minute);
    return true;
  };
  update(new Date());
  return { group, update };
}
