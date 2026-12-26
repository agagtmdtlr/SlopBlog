import { averageLinearColor } from '../look/screenColor';
import { createRandom as random } from '../../../../lib/math/random';
import { newCanvas } from '../../canvasArt';

/**
 * 왼쪽 모니터의 로파이 반복 그림 (2026-12-13 사용자 요청: "lofi에 어울리는 gif를 반복 재생", docs/content/home/lofiScreen.md "로파이 반복 그림").
 * 남의 GIF 대신 직접 그린 픽셀 그림이다: 비 내리는 밤, 창밖 도시 불빛과 달, 창턱에서 자는 고양이와 김 나는 머그.
 * 리소스 없이 작은 캔버스(`LOFI.size`)에 GIF처럼 1초에 `fps`장, `frames`장마다 처음으로 돌아가게 그린다.
 * 왼쪽 모니터가 이 캔버스를 픽셀 그림(`MonitorPixels`)으로 받아 텍스처로 올리고 CRT 셰이더가 키워 읽는다 (`DeskMonitor.show`·`frameChanged`).
 *
 * 모든 움직임은 장 번호만으로 정해지고 `frames`장 주기로 되풀이된다 (빗방울은 한 바퀴에 화면 높이의 정수 배만큼 떨어진다).
 *
 * 화면에는 포인터가 있어 책상 마우스로 움직이고, 버튼을 누른 채 끌면 창턱 머그를 집어 옮기며 공중에서 놓으면 중력으로 떨어진다
 * (2026-12-14 사용자 요청, `LOFI_PLAY`·`createLofiPlay`, docs/content/home/lofiScreen.md "포인터와 머그").
 */
export const LOFI = {
  /** 캔버스 크기 (픽셀, 4:3) */
  size: [160, 120] as const,
  /** 1초에 몇 장 */
  fps: 8,
  /** 한 바퀴 장 수 (4초) */
  frames: 32,
  /** 빗방울 수 */
  drops: 46,
  /** 창틀 안쪽 (창밖이 보이는 곳): 왼쪽, 위, 오른쪽, 창턱 윗면 */
  window: { left: 10, top: 8, right: 150, sill: 92 },
} as const;

/** 시각(초) → 지금 장 번호 (0 ~ frames − 1) */
export function lofiFrame(seconds: number): number {
  const frame = Math.floor(seconds * LOFI.fps) % LOFI.frames;
  return frame < 0 ? frame + LOFI.frames : frame;
}

interface Drop {
  x: number;
  y: number;
  /** 한 바퀴에 창 높이의 몇 배를 떨어지는지 (정수라 되풀이가 이어진다) */
  laps: number;
  length: number;
}

const DROPS: Drop[] = (() => {
  const next = random(7);
  return Array.from({ length: LOFI.drops }, () => ({
    x: next(),
    y: next(),
    laps: 2 + Math.floor(next() * 3),
    length: 3 + Math.floor(next() * 4),
  }));
})();

/** 빗방울 머리 자리 (창 안쪽 0~1 좌표). 비는 오른쪽 아래로 살짝 비스듬하다 */
export function dropPositions(frame: number): { x: number; y: number; length: number }[] {
  const t = (((frame % LOFI.frames) + LOFI.frames) % LOFI.frames) / LOFI.frames;
  return DROPS.map((d) => {
    const fall = (d.y + t * d.laps) % 1;
    return { x: (d.x + fall * 0.08) % 1, y: fall, length: d.length };
  });
}

/** 건물: 왼쪽 x, 너비, 높이 (창턱에서), 앞(1)·뒤(0) 줄 */
const BUILDINGS = (() => {
  const next = random(21);
  const list: { x: number; width: number; height: number; front: boolean; seed: number }[] = [];
  for (const front of [false, true]) {
    let x = LOFI.window.left - 4;
    while (x < LOFI.window.right) {
      const width = (front ? 12 : 9) + Math.floor(next() * (front ? 14 : 10));
      const height = (front ? 22 : 38) + Math.floor(next() * (front ? 22 : 30));
      list.push({ x, width, height, front, seed: Math.floor(next() * 1e6) });
      x += width + (front ? 2 + Math.floor(next() * 4) : 0);
    }
  }
  return list;
})();

const STARS = (() => {
  const next = random(5);
  return Array.from({ length: 18 }, () => ({ x: next(), y: next() * 0.45, phase: Math.floor(next() * LOFI.frames) }));
})();

const COLORS = {
  skyTop: '#16132e',
  skyBottom: '#463062',
  moon: '#f4e6c8',
  far: '#2a2148',
  near: '#1a1530',
  lit: ['#ffcf7a', '#ff9f8a', '#9fd8e8'],
  rain: 'rgba(170, 205, 235, 0.55)',
  frame: '#2b2230',
  frameEdge: '#3d3140',
  sill: '#5b4436',
  sillTop: '#7a5c47',
  wall: '#221c2a',
  cat: '#121018',
  catEar: '#1c1824',
  mug: '#e7d9c3',
  mugBand: '#d9826b',
  steam: 'rgba(235, 230, 245, 0.45)',
  glow: 'rgba(255, 180, 140, 0.10)',
  floor: '#2e2226',
  floorEdge: '#4a3538',
  pointer: '#f6f2ea',
  pointerEdge: '#0c0a10',
} as const;

/**
 * 포인터와 머그 놀이 (2026-12-14 사용자 요청: 왼쪽 모니터에 마우스 포인터, 책상 마우스로 클릭 앤 드래그해 화면 속 컵을 옮기고 공중에서 놓으면 중력으로 바닥에 떨어진다).
 * 좌표는 캔버스 픽셀(`LOFI.size`, y 아래로)이다.
 */
export const LOFI_PLAY = {
  /** 머그 몸통 너비·높이와 손잡이까지 너비 (그림은 `drawMug`). 처음 자리: 창턱 오른쪽 (몸통 왼쪽 x) */
  mug: { width: 9, height: 9, reach: 11, start: LOFI.window.right - 34 },
  /** 방 바닥 윗면 y: 창턱 밖에서 놓으면 여기까지 떨어진다. 그 아래를 바닥 띠로 칠한다 */
  floor: 116,
  /** 중력 (픽셀/초²), 튀어 오르는 몫, 이보다 느리게 닿으면 튀지 않는다 (픽셀/초) */
  gravity: 520,
  bounce: 0.28,
  rest: 30,
  /** 머그를 집는 자리를 몸통 둘레로 넉넉히 잡는 픽셀 (화면이 작아 포인터 끝을 맞추기 어렵다) */
  slack: 2,
  /** 포인터·머그가 움직일 때 다시 그리는 횟수의 상한 (1초에, 모니터 화면 다시 그리기를 아낀다) */
  fps: 24,
  /** 포인터 그림: X 테두리, W 안 (왼쪽 위 끝이 가리키는 자리) */
  arrow: ['X', 'XX', 'XWX', 'XWWX', 'XWWWX', 'XWWWWX', 'XWWWWWX', 'XWWXXXX', 'XWX', 'XX', 'X'],
} as const;

/** 포인터와 머그의 지금 상태 */
export interface LofiPlay {
  /** 포인터 끝 (캔버스 픽셀) */
  readonly pointer: { x: number; y: number };
  /** 머그 몸통 왼쪽 x, 바닥 y, 떨어지는 빠르기 (픽셀/초, 아래 +) */
  readonly mug: { x: number; y: number; vy: number };
  /** 집고 있는지, 떨어지는 중인지 */
  readonly held: boolean;
  readonly falling: boolean;
  /** 포인터를 옮긴다 (집고 있으면 머그도 따라간다). 바뀌었으면 true */
  point(x: number, y: number): boolean;
  /** 버튼을 누르거나 뗀다: 누를 때 포인터가 머그 위면 집고, 떼면 놓는다 (공중이면 떨어진다). 바뀌었으면 true */
  press(down: boolean): boolean;
  /** 떨어지기를 `dt`초 나아간다. `instant`면 바로 내려앉는다 (움직임 줄이기). 움직였으면 true */
  step(dt: number, instant?: boolean): boolean;
}

/** 머그를 놓은 자리 아래 내려앉을 윗면 y: 창턱 위에서 놓으면 창턱, 아니면 방 바닥 */
export function mugLanding(x: number, y: number): number {
  const { left, right, sill } = LOFI.window;
  const overSill = x + LOFI_PLAY.mug.reach > left - 8 && x < right + 8;
  return overSill && y <= sill + 0.5 ? sill : LOFI_PLAY.floor;
}

/** 포인터가 머그를 집을 수 있는 자리인지 */
export function overMug(px: number, py: number, mug: { x: number; y: number }): boolean {
  const { reach, height } = LOFI_PLAY.mug;
  const k = LOFI_PLAY.slack;
  return px >= mug.x - k && px <= mug.x + reach + k && py >= mug.y - height - k && py <= mug.y + k;
}

/** 처음엔 포인터가 화면 가운데, 머그는 창턱 오른쪽에 놓여 있다 */
export function createLofiPlay(): LofiPlay {
  const [width, height] = LOFI.size;
  const pointer = { x: (width - 1) / 2, y: (height - 1) / 2 };
  const mug = { x: LOFI_PLAY.mug.start as number, y: LOFI.window.sill as number, vy: 0 };
  let held = false;
  let falling = false;
  let landing: number = LOFI.window.sill;
  /** 집은 자리: 머그 몸통 왼쪽 아래에서 포인터까지 */
  const grip = { x: 0, y: 0 };
  const follow = () => {
    const { reach, height: tall } = LOFI_PLAY.mug;
    mug.x = Math.min(width - reach, Math.max(0, pointer.x - grip.x));
    mug.y = Math.min(LOFI_PLAY.floor, Math.max(tall + 1, pointer.y - grip.y));
  };
  return {
    pointer,
    mug,
    get held() {
      return held;
    },
    get falling() {
      return falling;
    },
    point(x, y) {
      const nx = Math.min(width - 1, Math.max(0, x));
      const ny = Math.min(height - 1, Math.max(0, y));
      if (nx === pointer.x && ny === pointer.y) return false;
      pointer.x = nx;
      pointer.y = ny;
      if (held) follow();
      return true;
    },
    press(down) {
      if (down) {
        if (held || !overMug(pointer.x, pointer.y, mug)) return false;
        held = true;
        falling = false;
        mug.vy = 0;
        grip.x = pointer.x - mug.x;
        grip.y = pointer.y - mug.y;
        return true;
      }
      if (!held) return false;
      held = false;
      landing = mugLanding(mug.x, mug.y);
      falling = mug.y < landing;
      if (!falling) mug.y = landing;
      mug.vy = 0;
      return true;
    },
    step(dt, instant = false) {
      if (!falling) return false;
      if (instant) {
        mug.y = landing;
        mug.vy = 0;
        falling = false;
        return true;
      }
      mug.vy += LOFI_PLAY.gravity * dt;
      mug.y += mug.vy * dt;
      if (mug.y >= landing) {
        mug.y = landing;
        if (mug.vy > LOFI_PLAY.rest) mug.vy = -mug.vy * LOFI_PLAY.bounce;
        else {
          mug.vy = 0;
          falling = false;
        }
      }
      return true;
    },
  };
}

/** 머그 (몸통 왼쪽 x, 바닥 y)와, 가만히 놓였으면 김 */
function drawMug(g: CanvasRenderingContext2D, x: number, y: number, f: number, steam: boolean): void {
  const mx = Math.round(x);
  const by = Math.round(y);
  g.fillStyle = COLORS.mug;
  g.fillRect(mx, by - 9, 9, 9);
  g.fillRect(mx + 9, by - 7, 2, 1);
  g.fillRect(mx + 10, by - 7, 1, 4);
  g.fillRect(mx + 9, by - 4, 2, 1);
  g.fillStyle = COLORS.mugBand;
  g.fillRect(mx, by - 6, 9, 2);
  if (!steam) return;
  g.fillStyle = COLORS.steam;
  for (let i = 0; i < 3; i++) {
    const p = ((f + (i * LOFI.frames) / 3) % LOFI.frames) / LOFI.frames;
    const sy = by - 11 - Math.floor(p * 14);
    const sx = mx + 3 + Math.round(Math.sin(p * Math.PI * 2 + i) * 2);
    g.globalAlpha = 1 - p;
    g.fillRect(sx, sy, 2, 2);
  }
  g.globalAlpha = 1;
}

/** 포인터 화살표: 왼쪽 위 끝이 (x, y) */
function drawPointer(g: CanvasRenderingContext2D, x: number, y: number): void {
  const px = Math.round(x);
  const py = Math.round(y);
  LOFI_PLAY.arrow.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      g.fillStyle = row[i] === 'X' ? COLORS.pointerEdge : COLORS.pointer;
      g.fillRect(px + i, py + j, 1, 1);
    }
  });
}

/** 한 장을 그린다 (캔버스 크기 `LOFI.size`). `play`가 있으면 머그를 그 자리에 그리고 포인터를 맨 위에 얹는다 */
export function drawLofiFrame(g: CanvasRenderingContext2D, frame: number, play?: LofiPlay): void {
  drawLofiBackground(g, frame);
  drawLofiPlay(g, frame, play);
}

/** 장 번호에만 따르는 배경(방·창밖·도시·비·고양이). 한 바퀴(`LOFI.frames`장)가 같아 장마다 한 번만 그려 두고 쓴다 */
export function drawLofiBackground(g: CanvasRenderingContext2D, frame: number): void {
  const [width, height] = LOFI.size;
  const { left, top, right, sill } = LOFI.window;
  const f = ((frame % LOFI.frames) + LOFI.frames) % LOFI.frames;
  g.imageSmoothingEnabled = false;

  // 방 벽 (창 둘레)
  g.fillStyle = COLORS.wall;
  g.fillRect(0, 0, width, height);

  // 창밖 하늘
  const sky = g.createLinearGradient(0, top, 0, sill);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(1, COLORS.skyBottom);
  g.fillStyle = sky;
  g.fillRect(left, top, right - left, sill - top);
  // 창밖 것(별, 달, 도시, 비)은 창 안쪽에만 그린다
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, sill - top);
  g.clip();

  // 별: 장마다 몇 개만 깜빡인다
  for (const s of STARS) {
    const on = (f + s.phase) % 16 !== 0;
    g.fillStyle = on ? 'rgba(255, 245, 220, 0.8)' : 'rgba(255, 245, 220, 0.25)';
    g.fillRect(Math.floor(left + s.x * (right - left)), Math.floor(top + 2 + s.y * (sill - top)), 1, 1);
  }

  // 초승달
  g.fillStyle = COLORS.moon;
  g.beginPath();
  g.arc(right - 26, top + 16, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = sky;
  g.beginPath();
  g.arc(right - 22, top + 13, 7, 0, Math.PI * 2);
  g.fill();

  // 도시: 뒤 줄은 옅게, 앞 줄은 짙게. 불 켜진 창은 건물마다 정해지고 몇 개는 바퀴마다 한 번 꺼졌다 켜진다
  for (const b of BUILDINGS) {
    const y = sill - b.height;
    g.fillStyle = b.front ? COLORS.near : COLORS.far;
    g.fillRect(b.x, y, b.width, b.height);
    const next = random(b.seed);
    for (let wy = y + 3; wy < sill - 3; wy += 4) {
      for (let wx = b.x + 2; wx < b.x + b.width - 2; wx += 3) {
        const roll = next();
        if (roll > (b.front ? 0.3 : 0.18)) continue;
        const color = COLORS.lit[Math.floor(next() * COLORS.lit.length)];
        const blink = Math.floor(next() * LOFI.frames * 3);
        if (blink < LOFI.frames && Math.abs(f - blink) < 3) continue;
        g.fillStyle = color;
        g.globalAlpha = b.front ? 0.9 : 0.55;
        g.fillRect(wx, wy, 1, 2);
        g.globalAlpha = 1;
      }
    }
  }

  // 비
  g.strokeStyle = COLORS.rain;
  g.lineWidth = 1;
  g.beginPath();
  for (const d of dropPositions(f)) {
    const x = Math.floor(left + d.x * (right - left)) + 0.5;
    const y = Math.floor(top + d.y * (sill - top + d.length) - d.length);
    g.moveTo(x, y);
    g.lineTo(x + 1, y + d.length);
  }
  g.stroke();
  g.restore();

  // 창틀: 바깥 테두리와 가운데 세로 살
  g.fillStyle = COLORS.frame;
  g.fillRect(left - 4, top - 4, right - left + 8, 4);
  g.fillRect(left - 4, top, 4, sill - top);
  g.fillRect(right, top, 4, sill - top);
  g.fillRect(Math.floor((left + right) / 2) - 1, top, 3, sill - top);
  g.fillStyle = COLORS.frameEdge;
  g.fillRect(left, top, right - left, 1);

  // 창턱
  g.fillStyle = COLORS.sillTop;
  g.fillRect(left - 8, sill, right - left + 16, 3);
  g.fillStyle = COLORS.sill;
  g.fillRect(left - 6, sill + 3, right - left + 12, 6);
  // 창턱 아래 방 안의 따뜻한 빛
  g.fillStyle = COLORS.glow;
  g.fillRect(0, sill + 9, width, height - sill - 9);
  // 방 바닥 (창턱 밖에서 놓은 머그가 떨어지는 곳)
  g.fillStyle = COLORS.floor;
  g.fillRect(0, LOFI_PLAY.floor, width, height - LOFI_PLAY.floor);
  g.fillStyle = COLORS.floorEdge;
  g.fillRect(0, LOFI_PLAY.floor, width, 1);

  // 자는 고양이 (창턱 왼쪽): 숨 쉬듯 등이 한 픽셀 오르내린다
  const breath = Math.sin((f / LOFI.frames) * Math.PI * 2) > 0 ? 1 : 0;
  const cx = left + 18;
  g.fillStyle = COLORS.cat;
  g.beginPath();
  g.ellipse(cx + 10, sill - 5 - breath / 2, 12, 5 + breath / 2, 0, Math.PI, 0);
  g.fill();
  g.fillRect(cx - 2, sill - 5, 24, 5);
  // 머리와 귀
  g.beginPath();
  g.arc(cx + 23, sill - 4, 4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = COLORS.catEar;
  g.fillRect(cx + 21, sill - 9, 2, 2);
  g.fillRect(cx + 25, sill - 9, 2, 2);
  // 꼬리가 창턱 앞으로 늘어진다
  g.fillStyle = COLORS.cat;
  g.fillRect(cx - 3, sill - 2, 2, 8);
  g.fillRect(cx - 5, sill + 5, 3, 2);

}

/** 배경 위에 얹는 것: 머그와 김, 포인터 (장 번호와 `play`에 따른다) */
export function drawLofiPlay(g: CanvasRenderingContext2D, frame: number, play?: LofiPlay): void {
  const { sill } = LOFI.window;
  const f = ((frame % LOFI.frames) + LOFI.frames) % LOFI.frames;
  // 머그와 김 (처음엔 창턱 오른쪽). 집거나 떨어지는 동안은 김이 없다
  const mug = play?.mug ?? { x: LOFI_PLAY.mug.start, y: sill };
  drawMug(g, mug.x, mug.y, f, !play || (!play.held && !play.falling));
  if (play) drawPointer(g, play.pointer.x, play.pointer.y);
}

export interface LofiLoop {
  readonly canvas: HTMLCanvasElement;
  /** 포인터와 머그 (`point`·`press`로 바꾼다) */
  readonly play: LofiPlay;
  /**
   * 시각(초)에 맞는 장을 그린다. 장이 바뀌었거나 포인터·머그가 움직였으면 다시 그리고 true (움직임은 1초에 `LOFI_PLAY.fps`번까지).
   * `frozen`(움직임 줄이기)이면 첫 장에 멈추고 머그는 바로 내려앉는다
   */
  update(seconds: number, frozen?: boolean): boolean;
  /** 포인터를 화면 −1~1 자리로 (x 오른쪽, y 위) 옮긴다 */
  point(u: number, v: number): void;
  /** 책상 마우스 버튼을 누르거나 뗐다 */
  press(down: boolean): void;
  /** 아직 그릴 것이 남았는지 (떨어지는 중이거나, 상한에 걸려 미룬 그림) */
  readonly busy: boolean;
  /**
   * 지금 장 배경의 평균색 (선형 RGB, 모니터 화면 빛의 색). 장마다 처음 한 번만 작은 배경 캔버스에서 재 둔다.
   * 머그·포인터는 그림의 1%도 안 돼 넣지 않는다
   */
  average(): readonly [number, number, number];
}

export function createLofiLoop(): LofiLoop {
  const [width, height] = LOFI.size;
  const canvas = newCanvas(width, height);
  const g = canvas.getContext('2d');
  const play = createLofiPlay();
  // 배경은 한 바퀴 32장뿐이라 장마다 한 번만 그려 작은 캔버스에 둔다 (약 2.4MB). 다시 그릴 때는 이 그림을 복사하고 머그·포인터만 얹는다
  // (2026-12-15 휴대폰 트레이스: 한 장 다시 그리기가 50~80ms였다)
  const backgrounds: (HTMLCanvasElement | null)[] = new Array<HTMLCanvasElement | null>(LOFI.frames).fill(null);
  const drawFrame = (target: CanvasRenderingContext2D, frame: number) => {
    const f = ((frame % LOFI.frames) + LOFI.frames) % LOFI.frames;
    let cached = backgrounds[f];
    if (!cached) {
      cached = document.createElement('canvas');
      cached.width = width;
      cached.height = height;
      // 평균색을 잴 때 읽으므로 CPU 쪽 캔버스로 둔다 (GPU 캔버스를 읽으면 그리기가 멈춘다)
      const cg = cached.getContext('2d', { willReadFrequently: true });
      if (!cg) {
        drawLofiFrame(target, frame, play);
        return;
      }
      drawLofiBackground(cg, f);
      backgrounds[f] = cached;
    }
    target.imageSmoothingEnabled = false;
    target.drawImage(cached, 0, 0);
    drawLofiPlay(target, f, play);
  };
  const averages: ([number, number, number] | null)[] = new Array<[number, number, number] | null>(LOFI.frames).fill(null);
  const measure = (f: number): [number, number, number] => {
    const cached = backgrounds[f];
    const cg = cached?.getContext('2d', { willReadFrequently: true });
    if (!cg) return [0, 0, 0];
    return averageLinearColor(cg.getImageData(0, 0, width, height).data);
  };
  let shown = -1;
  let dirty = false;
  let last = Number.NaN;
  let drawn = -Infinity;
  const loop: LofiLoop = {
    canvas,
    play,
    update(seconds, frozen = false) {
      const dt = Number.isNaN(last) ? 0 : Math.min(0.05, Math.max(0, seconds - last));
      last = seconds;
      if (play.step(dt, frozen)) dirty = true;
      const frame = frozen ? 0 : lofiFrame(seconds);
      const due = dirty && seconds - drawn >= 1 / LOFI_PLAY.fps;
      if ((frame === shown && !due) || !g) return false;
      shown = frame;
      dirty = false;
      drawn = seconds;
      drawFrame(g, frame);
      return true;
    },
    point(u, v) {
      if (play.point(((u + 1) / 2) * (width - 1), ((1 - v) / 2) * (height - 1))) dirty = true;
    },
    press(down) {
      if (play.press(down)) dirty = true;
    },
    get busy() {
      return dirty || play.falling;
    },
    average() {
      const f = Math.max(0, shown) % LOFI.frames;
      let value = averages[f];
      if (!value) {
        value = measure(f);
        // 배경을 아직 못 그렸으면(캔버스 없음) 다음에 다시 잰다
        if (backgrounds[f]) averages[f] = value;
      }
      return value;
    },
  };
  if (g) drawFrame(g, 0);
  shown = 0;
  return loop;
}
