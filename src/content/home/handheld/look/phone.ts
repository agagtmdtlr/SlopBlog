import { Shape, boxGeometry, extrudeGeometry, mergeGeometries, shapeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeMaterialSpec, type HomeMaterialSpec } from './homeMaterial';
import { homeSceneMaterial } from './homeSceneMaterial';
import { homeUnlitMaterial } from './homeUnlit';
import { ROOM_BOOST } from './roomBoost';

/**
 * 머그잔 옆에 화면이 위로 보이게 눕혀 둔 스마트폰 (2026-12-13 사용자 요청: 스마트폰을 만들어 머그잔 옆에, 화면부가 보이게 눕혀서).
 * 바랜 라벤더색 실리콘 케이스를 씌운 폰이고, 앞면은 검은 유리 한 장에 잠금 화면이 켜져 있다. 잠금 화면은 노을 하늘 배경화면에
 * 기기 시각(`HH:MM`)·날짜, 지금 재생 중인 노래 카드, 손전등·카메라 단추를 캔버스로 그린다. 시각은 탁상 시계와 함께 읽어
 * 분·날짜가 바뀔 때만 다시 그린다. 리소스 없음, 상표 없음.
 *
 * 그리기는 둘이다: 케이스(둥근 모서리 판을 돌출하고 옆 단추를 합친 한 메시, 공용 PBR)와 화면 유리(빛을 받지 않는 그림 판).
 * 화면은 스스로 빛나는 것처럼 방 빛과 상관없이 보이고(`toneMapped` 없음), 책상에 빛을 내지는 않는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 폰 바닥 가운데, x 오른쪽(폭), y 폰 위쪽(돌림 0이면 화면 위가 뒤를 본다), z 위(화면 쪽).
 */
export const PHONE = {
  /** 케이스까지 잰 폭·길이·두께 (약 7.1 × 14.7 × 0.9cm), 모서리 반지름 */
  width: 0.79,
  length: 1.63,
  thickness: 0.1,
  corner: 0.11,
  /** 케이스 모서리를 둥글린 폭 (옆과 위아래) */
  bevel: 0.022,
  /** 유리가 케이스 가장자리에서 들어온 폭 (케이스 테두리), 케이스 윗면 위로 뜬 높이 */
  glassInset: 0.028,
  glassLift: 0.003,
  /** 화면 그림 폭 (px). 높이는 유리 비율을 따른다 */
  canvasWidth: 360,
  /** 화면 밝기 (그림 색에 곱한다). 어두운 방에서 화면만 튀지 않게 조금 낮춘다 */
  screenGain: 0.85,
  /** sRGB 색: 케이스(바랜 라벤더 실리콘) */
  colors: { case: 0x9a8cb6 },
  /** 케이스 거칠기 (무광 실리콘) */
  roughness: 0.62,
  /** 방 빛(환경 맵)을 더 받는 배율. 키보드 앞은 창 빛줄기 밖이라 머그와 같은 꾀를 쓴다 */
  roomBoost: ROOM_BOOST.phone,
} as const;

/** 유리(화면 그림 판)의 폭·길이·모서리 반지름 */
export function phoneGlass(): { width: number; length: number; corner: number } {
  const { width, length, corner, glassInset } = PHONE;
  return { width: width - glassInset * 2, length: length - glassInset * 2, corner: corner - glassInset };
}

/** 잠금 화면 글자: 시각 `HH:MM`(24시간, 탁상 시계와 같다), 날짜 `M월 D일 X요일` */
export interface LockText {
  readonly time: string;
  readonly date: string;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** 이 시각의 잠금 화면 글자 (DOM 없음) */
export function lockText(time: Date): LockText {
  const two = (n: number) => String(n).padStart(2, '0');
  return {
    time: `${two(time.getHours())}:${two(time.getMinutes())}`,
    date: `${time.getMonth() + 1}월 ${time.getDate()}일 ${WEEKDAYS[time.getDay()]}요일`,
  };
}

/** 가운데 원점, 폭 `w`·길이 `l`·모서리 반지름 `r`인 둥근 사각형 */
function roundedRect(w: number, l: number, r: number): Shape {
  const x = w / 2;
  const y = l / 2;
  const shape = new Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x, y - r);
  shape.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-x + r, y);
  shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-x, -y + r);
  shape.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/**
 * 케이스: 둥근 모서리 판을 두께만큼 돌출하고 가장자리를 둥글린 몸에, 오른쪽 전원 단추와 왼쪽 음량 단추 둘을 합친 한 지오메트리.
 * 바닥이 z = 0, 윗면이 z = `thickness`다.
 */
export function phoneCaseGeometry(): Geometry {
  const { width, length, thickness, corner, bevel } = PHONE;
  const body = extrudeGeometry(roundedRect(width - bevel * 2, length - bevel * 2, corner - bevel), {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 4,
  });
  body.translate(0, 0, bevel);
  // 옆 단추: 케이스 옆면에서 조금 튀어나온 둥근 막대 (상자로 줄인다)
  const button = (side: number, y: number, size: number) => {
    const box = boxGeometry({ width: 0.02, height: size, depth: 0.032 }).toNonIndexed();
    box.translate(side * (width / 2 + 0.002), y, thickness / 2);
    return box;
  };
  const parts = [body, button(1, length * 0.17, 0.2), button(-1, length * 0.24, 0.15), button(-1, length * 0.08, 0.15)];
  return mergeGeometries(parts);
}

/** 화면 유리 판: 케이스 윗면 바로 위의 둥근 사각형. uv는 판 전체에 0~1로 깐다 (v 1이 폰 위쪽) */
export function phoneGlassGeometry(): Geometry {
  const glass = phoneGlass();
  const geometry = shapeGeometry(roundedRect(glass.width, glass.length, glass.corner), { curveSegments: 8 });
  const position = geometry.attribute('position');
  const uv = geometry.attribute('uv');
  for (let i = 0; i < position.count; i++) {
    uv.set(i, 0, position.get(i, 0) / glass.width + 0.5);
    uv.set(i, 1, position.get(i, 1) / glass.length + 0.5);
  }
  uv.markChanged();
  geometry.translate(0, 0, PHONE.thickness + PHONE.glassLift);
  return geometry;
}

/** 캔버스 위 둥근 사각형 경로 */
function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 되풀이되는 작은 난수 (별 자리) */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * 잠금 화면 그림. 둘레는 검은 유리 테두리이고, 그 안 둥근 화면에 노을 배경화면(별, 지는 해, 겹친 언덕)·상태 표시줄·자물쇠·날짜·
 * 큰 시각·지금 재생 중 카드·손전등과 카메라 단추·홈 막대를 그린다. 마지막에 유리 반사처럼 옅은 사선 빛을 덮는다.
 */
export function drawLockScreen(canvas: HTMLCanvasElement, text: LockText): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const s = W / 360;
  ctx.save();
  ctx.fillStyle = '#060608';
  ctx.fillRect(0, 0, W, H);

  // 화면 (유리 테두리 안)
  const b = 12 * s;
  const dw = W - b * 2;
  const dh = H - b * 2;
  roundRectPath(ctx, b, b, dw, dh, 34 * s);
  ctx.clip();

  // 노을 하늘
  const sky = ctx.createLinearGradient(0, b, 0, b + dh);
  sky.addColorStop(0, '#1b1838');
  sky.addColorStop(0.32, '#43306a');
  sky.addColorStop(0.58, '#a5546f');
  sky.addColorStop(0.72, '#e8875d');
  sky.addColorStop(0.82, '#f6bd73');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const rand = random(17);
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.25 + rand() * 0.5;
    ctx.fillStyle = '#fff4e0';
    ctx.beginPath();
    ctx.arc(b + rand() * dw, b + rand() * dh * 0.36, (0.6 + rand() * 1.1) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 지는 해와 그 둘레 빛
  const sunX = W * 0.62;
  const sunY = b + dh * 0.8;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 150 * s);
  glow.addColorStop(0, 'rgba(255, 226, 170, 0.75)');
  glow.addColorStop(1, 'rgba(255, 180, 120, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe3a8';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44 * s, 0, Math.PI * 2);
  ctx.fill();

  // 겹친 언덕 (먼 것은 보라, 가까운 것은 짙은 남색)
  const hills = (base: number, bumps: readonly number[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, b + dh * base);
    const step = W / (bumps.length - 1);
    for (let i = 1; i < bumps.length; i++) {
      const x0 = step * (i - 1);
      const x1 = step * i;
      ctx.quadraticCurveTo((x0 + x1) / 2, b + dh * (base - bumps[i] * 2), x1, b + dh * (base - bumps[i] * 0.3));
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  hills(0.82, [0, 0.03, 0.05, 0.02, 0.06, 0.01], '#4a3163');
  hills(0.88, [0, 0.04, 0.01, 0.05, 0.02, 0.03], '#241a3b');

  // 상태 표시줄: 가운데 카메라 구멍, 오른쪽 와이파이·전지
  ctx.fillStyle = '#060608';
  ctx.beginPath();
  ctx.arc(W / 2, b + 20 * s, 7 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 248, 238, 0.92)';
  ctx.lineWidth = 2 * s;
  roundRectPath(ctx, W - b - 46 * s, b + 14 * s, 26 * s, 12 * s, 3 * s);
  ctx.stroke();
  ctx.fillRect(W - b - 43 * s, b + 17 * s, 15 * s, 6 * s);
  ctx.fillRect(W - b - 19 * s, b + 17.5 * s, 2 * s, 5 * s);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(W - b - 66 * s, b + 27 * s, (4 + i * 4) * s, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();
  }

  // 자물쇠
  const lockY = b + 64 * s;
  ctx.beginPath();
  ctx.arc(W / 2, lockY, 6 * s, Math.PI, 0);
  ctx.stroke();
  roundRectPath(ctx, W / 2 - 9 * s, lockY, 18 * s, 14 * s, 3 * s);
  ctx.fill();

  // 날짜와 큰 시각
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${20 * s}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  ctx.fillText(text.date, W / 2, b + 108 * s);
  ctx.font = `300 ${96 * s}px system-ui, -apple-system, "Helvetica Neue", sans-serif`;
  ctx.fillText(text.time, W / 2, b + 178 * s);

  // 지금 재생 중 카드
  const cardX = b + 18 * s;
  const cardY = b + 262 * s;
  const cardW = dw - 36 * s;
  const cardH = 76 * s;
  ctx.fillStyle = 'rgba(255, 245, 235, 0.16)';
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 18 * s);
  ctx.fill();
  const art = ctx.createLinearGradient(cardX + 14 * s, cardY + 14 * s, cardX + 62 * s, cardY + 62 * s);
  art.addColorStop(0, '#f2a65e');
  art.addColorStop(1, '#6a3c86');
  ctx.fillStyle = art;
  roundRectPath(ctx, cardX + 14 * s, cardY + 14 * s, 48 * s, 48 * s, 9 * s);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255, 248, 238, 0.95)';
  ctx.font = `600 ${16 * s}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  ctx.fillText('노을 플레이리스트', cardX + 74 * s, cardY + 30 * s);
  ctx.fillStyle = 'rgba(255, 248, 238, 0.7)';
  ctx.font = `400 ${13 * s}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  ctx.fillText('지금 재생 중', cardX + 74 * s, cardY + 52 * s);
  ctx.fillStyle = 'rgba(255, 248, 238, 0.92)';
  ctx.fillRect(cardX + cardW - 34 * s, cardY + 28 * s, 5 * s, 20 * s);
  ctx.fillRect(cardX + cardW - 24 * s, cardY + 28 * s, 5 * s, 20 * s);

  // 손전등·카메라 단추와 홈 막대
  const buttonY = H - b - 62 * s;
  for (const x of [b + 48 * s, W - b - 48 * s]) {
    ctx.fillStyle = 'rgba(10, 8, 20, 0.35)';
    ctx.beginPath();
    ctx.arc(x, buttonY, 25 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255, 248, 238, 0.9)';
  roundRectPath(ctx, b + 44 * s, buttonY - 4 * s, 8 * s, 16 * s, 2 * s);
  ctx.fill();
  ctx.fillRect(b + 42 * s, buttonY - 11 * s, 12 * s, 6 * s);
  roundRectPath(ctx, W - b - 60 * s, buttonY - 8 * s, 24 * s, 17 * s, 4 * s);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - b - 48 * s, buttonY + 0.5 * s, 4.5 * s, 0, Math.PI * 2);
  ctx.stroke();
  roundRectPath(ctx, W / 2 - 56 * s, H - b - 16 * s, 112 * s, 5 * s, 2.5 * s);
  ctx.fill();
  ctx.restore();

  // 유리 반사: 왼쪽 위에서 옅게 비끼는 빛
  const sheen = ctx.createLinearGradient(0, 0, W * 0.9, H * 0.55);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.03)');
  sheen.addColorStop(0.46, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);
}

/** 폰 케이스 재질 값 묶음 (무광 플라스틱) */
export function phoneCaseSpec(): HomeMaterialSpec {
  return homeMaterialSpec({ srgb: PHONE.colors.case, roughness: PHONE.roughness, surface: SURFACE_KINDS.plastic, wear: 'plasticMatte', roomBoost: PHONE.roomBoost });
}

/** 폰 scene 노드: 케이스와 빛 안 받는 화면(잠금 화면 그림), 시각으로 화면을 다시 그리는 `update` */
export interface PhoneNodes {
  readonly group: Node;
  /** 이 시각으로 잠금 화면을 맞춘다. 분·날짜가 바뀌어 다시 그렸으면 참 */
  update(time: Date): boolean;
}

/** 화면이 위를 보게 눕힌 스마트폰 (scene 노드). 원점은 폰 바닥 가운데, z 위다. 부르는 쪽이 책상 위 자리에 놓는다. */
export function phoneNodes(): PhoneNodes {
  const group = new Node('phone');

  const body = new Mesh(phoneCaseGeometry(), homeSceneMaterial(phoneCaseSpec()));
  body.castShadow = true;
  group.add(body);

  const glass = phoneGlass();
  const canvas = newCanvas(PHONE.canvasWidth, Math.round((PHONE.canvasWidth * glass.length) / glass.width));
  const texture = canvasImage(canvas, { anisotropy: 8 });
  const gain = PHONE.screenGain;
  const screen = new Mesh(phoneGlassGeometry(), homeUnlitMaterial({ color: [gain, gain, gain], map: texture, toneMapped: false, label: 'phone-screen' }));
  screen.name = 'phone-screen';
  group.add(screen);

  let shown: LockText | null = null;
  const update = (time: Date): boolean => {
    const next = lockText(time);
    if (shown && shown.time === next.time && shown.date === next.date) return false;
    shown = next;
    drawLockScreen(canvas, next);
    texture.needsUpdate();
    return true;
  };
  update(new Date());
  return { group, update };
}
