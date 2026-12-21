import { boxGeometry, planeGeometry, torusGeometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import type { ImageTexture } from '../../../../lib/texture';
import { linearHex } from '../../../../lib/math/color';
import { newCanvas, FONT_STACKS } from '../../canvasArt';
import { type CalendarSheet, MONTH_NAMES, calendarSheet, sameSheet } from '../calendarPage';
import { canvasImage } from './canvasImage';
import { homeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { ROOM_BOOST } from './roomBoost';

/**
 * 책상 위 스탠드 종이 달력 (2026-12-11 사용자 요청). 판지 두 장을 ㅅ자로 세운 탁상 달력이고, 앞쪽 판에 스프링으로 묶은 종이 묶음이
 * 걸려 있다. 맨 앞 장은 보는 사람의 기기 날짜로 이번 달을 그리고 오늘에 빨간 체크 표시를 긋는다 (`calendarPage.ts`, 날이 바뀌면 다시 그림).
 * 특정 회사의 상표·로고는 넣지 않는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 달력 바닥 가운데, x는 오른쪽, y는 뒤, z는 위다. 앞면은 −y(보는 쪽)를 본다.
 */
export const CALENDAR = {
  /** 너비 약 15cm */
  width: 1.65,
  /** 높이 약 10cm */
  height: 1.1,
  /** 판 하나가 세로에서 뒤로 누운 각 (rad) */
  lean: (17 * Math.PI) / 180,
  /** 판지 두께 */
  board: 0.022,
  /** 종이 묶음 두께 */
  stack: 0.03,
  /** 스프링 고리 수·반지름·굵기 */
  rings: { count: 24, radius: 0.045, tube: 0.007 },
  /** 방 빛(환경 맵)을 더 받는 배율 (키보드의 `roomBoost`와 같은 꾀) */
  roomBoost: ROOM_BOOST.calendar,
  /** 종이 바탕색 배수: 저녁 방의 남색 빛만으로는 흰 종이가 잿빛으로 묻혀 이만큼 곱한다 */
  paperGain: 4,
  /** sRGB 색: 판지, 종이 옆면, 스프링 */
  colors: { board: 0x2b3446, edge: 0xe9e2d2, wire: 0x9aa0a8 },
  /** 달력 장 그림 색 */
  ink: { paper: '#f6f1e6', text: '#2a2b33', faint: '#9a968c', sunday: '#d2352b', saturday: '#2f62b8', accent: '#d2352b', rule: '#d8d1c2' },
} as const;

/** 판 하나의 비스듬한 길이 */
const SLANT = CALENDAR.height / Math.cos(CALENDAR.lean);
/** 바닥에서 두 판 아래 끝 사이 거리 */
const BASE = 2 * CALENDAR.height * Math.tan(CALENDAR.lean);
/** 달력 장 크기 (월드): 스프링 아래로 판보다 조금 작게 */
const SHEET = { width: CALENDAR.width * 0.96, height: SLANT * 0.86 };
/** 달력 장 그림 크기 (px) */
const CANVAS = { width: 1024, height: Math.round((1024 * SHEET.height) / SHEET.width) };

function material(options: { color?: number; gain?: number; map?: ImageTexture; roughness: number; surface: number; metallic?: number }): Material {
  const gain = options.gain ?? 1;
  const [r, g, b] = linearHex(options.color ?? 0xffffff);
  return homeSceneMaterial(
    homeMaterialSpec({
      color: [r * gain, g * gain, b * gain],
      roughness: options.roughness,
      metallic: options.metallic,
      surface: options.surface,
      map: options.map,
      roomBoost: CALENDAR.roomBoost,
      slotted: true,
    }),
  );
}

const FONT = FONT_STACKS.helvetica;

/** 달력 한 장 그림: 위에 스프링 구멍 줄, 큰 달 숫자와 달 이름·해, 요일 줄, 날짜 칸. 일요일은 빨강, 토요일은 파랑, 오늘은 빨간 체크 표시 */
export function drawCalendarSheet(canvas: HTMLCanvasElement, sheet: CalendarSheet): void {
  const { width: W, height: H } = canvas;
  const g = canvas.getContext('2d');
  if (!g) return;
  const { ink } = CALENDAR;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = ink.paper;
  g.fillRect(0, 0, W, H);

  // 스프링 구멍
  const holes = CALENDAR.rings.count;
  g.fillStyle = '#3a3a40';
  for (let i = 0; i < holes; i++) {
    const x = ((i + 0.5) / holes) * W;
    g.beginPath();
    g.ellipse(x, H * 0.035, W * 0.006, H * 0.012, 0, 0, Math.PI * 2);
    g.fill();
  }

  const left = W * 0.06;
  const right = W * 0.94;
  // 머리: 큰 달 숫자, 옆에 달 이름과 해
  g.textBaseline = 'alphabetic';
  g.fillStyle = ink.accent;
  g.font = `800 ${H * 0.2}px ${FONT}`;
  g.textAlign = 'left';
  const monthText = String(sheet.month);
  g.fillText(monthText, left, H * 0.26);
  const numberWidth = g.measureText(monthText).width;
  g.fillStyle = ink.text;
  g.font = `700 ${H * 0.065}px ${FONT}`;
  g.fillText(MONTH_NAMES[sheet.month - 1], left + numberWidth + W * 0.025, H * 0.18);
  g.fillStyle = ink.faint;
  g.font = `500 ${H * 0.05}px ${FONT}`;
  g.fillText(String(sheet.year), left + numberWidth + W * 0.027, H * 0.255);

  // 요일 줄
  const column = (right - left) / 7;
  const colors = [ink.sunday, ink.text, ink.text, ink.text, ink.text, ink.text, ink.saturday];
  const top = H * 0.33;
  g.textAlign = 'center';
  g.font = `700 ${H * 0.045}px ${FONT}`;
  ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].forEach((day, i) => {
    g.fillStyle = colors[i];
    g.fillText(day, left + column * (i + 0.5), top);
  });
  g.strokeStyle = ink.rule;
  g.lineWidth = H * 0.004;
  g.beginPath();
  g.moveTo(left, top + H * 0.025);
  g.lineTo(right, top + H * 0.025);
  g.stroke();

  // 날짜 칸
  const gridTop = top + H * 0.04;
  const row = (H * 0.95 - gridTop) / sheet.weeks.length;
  g.font = `600 ${Math.min(row * 0.5, H * 0.075)}px ${FONT}`;
  g.textBaseline = 'middle';
  sheet.weeks.forEach((week, r) => {
    const y = gridTop + row * (r + 0.5);
    week.forEach((day, i) => {
      if (day === null) return;
      const x = left + column * (i + 0.5);
      g.fillStyle = colors[i];
      g.fillText(String(day), x, y);
      if (day !== sheet.today) return;
      // 오늘: 빨간 마커로 그은 체크 표시. 숫자가 비쳐 보이게 조금 투명하게 긋는다 (2026-12-11 사용자 요청, 전에는 동그라미)
      g.save();
      g.globalAlpha = 0.85;
      g.strokeStyle = ink.accent;
      g.lineWidth = H * 0.018;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(x - column * 0.34, y - row * 0.02);
      g.lineTo(x - column * 0.1, y + row * 0.34);
      g.quadraticCurveTo(x + column * 0.12, y - row * 0.12, x + column * 0.42, y - row * 0.5);
      g.stroke();
      g.restore();
    });
  });
}

/** 달력 scene 노드: 판·종이 묶음·맨 앞 장(`paper` 재질, 슬롯 `calendarPaper`)·스프링과 날짜로 장을 고치는 `update` */
export interface CalendarNodes {
  readonly group: Node;
  readonly paper: Material;
  /** 이 시각의 날짜로 장을 고친다. 날이 바뀌어 다시 그렸으면 참 */
  update(time: Date): boolean;
}

/** 책상 위 스탠드 달력 (scene 노드): ㅅ자로 세운 판지 두 장, 앞 판의 종이 묶음과 맨 앞 장, 꼭대기 스프링 */
export function calendarNodes(): CalendarNodes {
  const group = new Node('desk-calendar');
  const { width, lean, board, stack, rings, colors } = CALENDAR;
  const boardMaterial = material({ color: colors.board, roughness: 0.75, surface: SURFACE_KINDS.paper });

  // 판 하나: 아래 끝을 축으로 세운 얇은 판. `tilt`가 음수면 위 끝이 뒤(+y)로 눕는다.
  const panel = (y: number, tilt: number): Node => {
    const pivot = new Node().setPosition(0, y, 0).setRotation(tilt, 0, 0);
    const plate = new Mesh(boxGeometry({ width, height: board, depth: SLANT }), boardMaterial).setPosition(0, 0, SLANT / 2);
    plate.castShadow = true;
    pivot.add(plate);
    group.add(pivot);
    return pivot;
  };
  const front = panel(-BASE / 2, -lean);
  panel(BASE / 2, lean);

  // 앞 판 앞에 걸린 종이 묶음 (옆면은 종이 색)
  const pages = new Mesh(
    boxGeometry({ width: SHEET.width, height: stack, depth: SHEET.height }),
    material({ color: colors.edge, gain: 1.6, roughness: 0.9, surface: SURFACE_KINDS.paper }),
  );
  const sheetZ = SLANT - SHEET.height / 2 - SLANT * 0.035;
  pages.setPosition(0, -board / 2 - stack / 2, sheetZ);
  pages.castShadow = true;
  front.add(pages);

  // 맨 앞 장: 이번 달 그림
  const canvas = newCanvas(CANVAS.width, CANVAS.height);
  const texture = canvasImage(canvas, { anisotropy: 8 });
  const paper = material({ map: texture, gain: CALENDAR.paperGain, roughness: 0.85, surface: SURFACE_KINDS.paper });
  const page = new Mesh(planeGeometry({ width: SHEET.width, height: SHEET.height }), paper);
  page.name = 'calendarPage';
  page.setRotation(Math.PI / 2, 0, 0).setPosition(0, -board / 2 - stack - 0.002, sheetZ);
  front.add(page);

  // 꼭대기 스프링: 두 판 위 끝을 감싸는 고리들 (고리 면은 y·z 면)
  const wire = material({ color: colors.wire, roughness: 0.35, metallic: 1, surface: SURFACE_KINDS.metal });
  const ring = torusGeometry({ radius: rings.radius, tube: rings.tube, radialSegments: 6, tubularSegments: 18 });
  ring.rotateY(Math.PI / 2);
  for (let i = 0; i < rings.count; i++) {
    const loop = new Mesh(ring, wire).setPosition(((i + 0.5) / rings.count - 0.5) * SHEET.width, 0, CALENDAR.height - rings.radius * 0.6);
    loop.castShadow = true;
    group.add(loop);
  }

  let shown: CalendarSheet | null = null;
  const update = (time: Date): boolean => {
    const sheet = calendarSheet(time);
    if (sameSheet(shown, sheet)) return false;
    shown = sheet;
    drawCalendarSheet(canvas, sheet);
    texture.needsUpdate();
    return true;
  };
  update(new Date());
  return { group, paper, update };
}
