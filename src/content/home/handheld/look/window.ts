import { cylinderGeometry, Geometry, mergeGeometries, roundedBoxGeometry, triangulateShape } from '../../../../lib/geometry';
import { Vector2, Vector3 } from '../../../../lib/math';
import { linearHex } from '../../../../lib/math/color';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { newCanvas } from '../../canvasArt';
import { SPECKLES } from '../deskPaint';
import { homeSceneMaterial } from './homeSceneMaterial';
import { WINDOW } from './room';
import { sashGlass, sashSlide, setWindowOpenAmount, windowOpenAmount, windowSashes, type Sash } from './sash';
import { DESK, drawSpeckle, finishMaterial, textureOf } from './studentDesk';

/**
 * 왼쪽 벽의 미닫이 창 (2026-12-13 사용자 요청: 평평한 상자뿐이던 창틀에 입체감과 디테일).
 * 흰 칠 나무 창틀(두 홈을 가르는 칸막이와 턱이 있는 단면), 홈마다 끼운 창짝 두 개(안쪽 모서리를 비스듬히 깎은 막대, 가운데서 겹치는 선대, 얇은 유리),
 * 겹친 선대의 잠금쇠, 방 쪽 벽에 두른 몰딩(옆 두 쪽 위에 처마 턱이 있는 윗 몰딩), 앞이 둥근 창턱과 그 밑 받침 판.
 * 창은 닫혀 있다가 (2026-12-14 사용자 요청, `WINDOW.sash.open`) 바깥 홈의 오른쪽(뒤) 짝을 끌어 앞 짝 뒤로 밀어 연다
 * (마우스로 끌어 창문을 열고 닫는다. 터치도 된다, `DeskWindow`). 끝까지 열면 창 뒤 절반이 트인다.
 * 칠에는 결 따라 옅은 붓 자국·나뭇결과 작은 얼룩이 있다. 단면을 곧게 밀어 낸 막대를 재질별로 한 메시에 모아 그리기 호출은 셋(칠·유리·쇠)이고,
 * 움직이는 오른쪽 짝은 칠·유리 둘을 따로 그린다 (멈춰 있으면 칠은 묶음이 창틀과 다시 잇는다, docs/lib/batching.md).
 * 판 좌표(x 오른쪽, y 안쪽, z 위)이고 치수는 `look/room.ts`의 `WINDOW`, 창짝 자리는 `look/sash.ts`다. 창짝 막대가 만드는 빛 무늬도 같은 값으로 그린다.
 */
export const WINDOW_TRIM = {
  /** 방 쪽 몰딩: 구멍 가장자리에서 바깥으로 너비, 벽에서 나온 두께, 윗 몰딩이 옆 몰딩보다 양옆으로 더 나간 만큼 */
  casing: { width: 0.6, depth: 0.13, headOverhang: 0.06 },
  /** 창턱 밑 받침 판 높이 (창턱 치수는 `WINDOW.sill`) */
  apron: 0.45,
  /** 잠금쇠 높이 (창짝 아래 끝에서) */
  lockZ: 6.2,
  /** 잠금쇠 (바랜 알루미늄). 칠 바탕은 `deskPaint.ts`의 `SPECKLES.windowPaint` */
  metal: 0xb4b0a6,
  /** 유리: 바탕색, 불투명도, 거칠기 */
  glass: { color: 0xe8f2f0, opacity: 0.06, roughness: 0.05 },
  /** 칠 그림 한 장이 덮는 길이 */
  tile: 6,
} as const;

type P2 = readonly [number, number];
type Axis = 0 | 1 | 2;

/** 이웃 면 사이가 이 각보다 작으면 법선을 섞어 둥글게, 크면 모서리로 둔다 */
const SMOOTH = Math.cos((40 * Math.PI) / 180);

/**
 * 단면 윤곽을 곧게 밀어 낸 막대 (색인 없는 삼각형, 법선·uv 포함). 윤곽 점 (a, b)는 판 좌표 축 `a`·`b`의 값이고,
 * 막대는 축 `along`을 따라 from~to에 놓인다. uv는 막대 길이 방향이 u라 칠 결이 막대를 따른다.
 */
export function sweep(profile: readonly P2[], a: Axis, b: Axis, along: Axis, from: number, to: number, tile: number = WINDOW_TRIM.tile): Geometry {
  // 윤곽을 반시계로 맞춘다 (바깥 법선 = 진행 방향의 오른쪽)
  const area = profile.reduce((sum, p, i) => {
    const q = profile[(i + 1) % profile.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const pts = area < 0 ? [...profile].reverse() : [...profile];
  const n = pts.length;
  const segNormal = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy);
    return [dy / len, -dx / len] as P2;
  });
  const cornerNormal = (seg: number, other: number): P2 => {
    const s = segNormal[seg];
    const o = segNormal[other];
    if (s[0] * o[0] + s[1] * o[1] < SMOOTH) return s;
    const x = s[0] + o[0];
    const y = s[1] + o[1];
    const len = Math.hypot(x, y);
    return [x / len, y / len];
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  // 지역 좌표 (윤곽 a, 윤곽 b, 길이 s)를 판 좌표 축에 놓는다. 축 순서가 홀수 치환이면 삼각형 돌림을 뒤집는다.
  const flip = (a + 1) % 3 !== b;
  const put = (pa: number, pb: number, s: number, na: number, nb: number, ns: number, u: number, v: number) => {
    const p = [0, 0, 0];
    const q = [0, 0, 0];
    p[a] = pa;
    p[b] = pb;
    p[along] = s;
    q[a] = na;
    q[b] = nb;
    q[along] = ns;
    positions.push(p[0], p[1], p[2]);
    normals.push(q[0], q[1], q[2]);
    uvs.push(u, v);
  };
  type V = [number, number, number, number, number, number, number, number];
  const tri = (x: V, y: V, z: V) => {
    for (const v of flip ? [x, z, y] : [x, y, z]) put(...v);
  };

  // 옆면
  let arc = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const np = cornerNormal(i, (i + n - 1) % n);
    const nq = cornerNormal(i, (i + 1) % n);
    const v0 = arc / tile;
    const v1 = (arc + len) / tile;
    arc += len;
    const a0: V = [p[0], p[1], from, np[0], np[1], 0, from / tile, v0];
    const b0: V = [q[0], q[1], from, nq[0], nq[1], 0, from / tile, v1];
    const a1: V = [p[0], p[1], to, np[0], np[1], 0, to / tile, v0];
    const b1: V = [q[0], q[1], to, nq[0], nq[1], 0, to / tile, v1];
    tri(a0, b0, b1);
    tri(a0, b1, a1);
  }
  // 양 끝 마구리
  const faces = triangulateShape(
    pts.map((p) => new Vector2(p[0], p[1])),
    [],
  );
  for (const face of faces) {
    // 삼각형 돌림을 윤곽과 같은 반시계로 맞춘다
    const [i, j, k] = cross2(pts[face[0]], pts[face[1]], pts[face[2]]) < 0 ? [face[0], face[2], face[1]] : face;
    const cap = (s: number, ns: number, idx: number): V => [pts[idx][0], pts[idx][1], s, 0, 0, ns, pts[idx][0] / tile, pts[idx][1] / tile];
    tri(cap(to, 1, i), cap(to, 1, j), cap(to, 1, k));
    tri(cap(from, -1, i), cap(from, -1, k), cap(from, -1, j));
  }

  const geometry = new Geometry();
  geometry.setAttribute('position', new Float32Array(positions), 3);
  geometry.setAttribute('normal', new Float32Array(normals), 3);
  geometry.setAttribute('uv', new Float32Array(uvs), 2);
  return geometry;
}

function cross2(p: P2, q: P2, r: P2): number {
  return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
}

/** 단면 점 (안쪽 거리 n, 다른 축 값 t)을 가장자리 `edge`에서 `sign` 쪽으로 n만큼 들어간 점으로 바꾼다. 결과는 (다른 축, 가장자리 축) 순서 */
function inward(points: readonly P2[], edge: number, sign: 1 | -1): P2[] {
  return points.map(([n, t]) => [t, edge + sign * n] as P2);
}

/** 창틀 단면 (n: 구멍 안쪽으로 들어간 거리, t: 판 x). 홈 바닥판 위로 바깥 턱·가운데 칸막이·방 쪽 턱이 솟아 두 홈을 만든다 */
function frameProfile(): P2[] {
  const { frame } = WINDOW;
  const xo = WINDOW.wallX - frame.depth[1];
  const xi = WINDOW.wallX - frame.depth[0];
  const mid = (xo + xi) / 2;
  const { width: w, base, fin } = frame;
  const c = 0.025;
  // 솟은 턱 하나: t 범위 [t0, t1], 끝 두 모서리를 살짝 깎는다
  const tooth = (t0: number, t1: number): P2[] => [
    [w - c, t0],
    [w, t0 + c],
    [w, t1 - c],
    [w - c, t1],
  ];
  return [
    [0, xo],
    ...tooth(xo, xo + fin),
    [base, xo + fin],
    [base, mid - fin / 2],
    ...tooth(mid - fin / 2, mid + fin / 2),
    [base, mid + fin / 2],
    [base, xi - fin],
    ...tooth(xi - fin, xi),
    [0, xi],
  ];
}

/** 창짝 막대 단면 (n: 막대 바깥 끝에서 유리 쪽으로, t: 창짝 가운데에서 방 쪽 +). 방 쪽 유리 모서리를 비스듬히 깎았다 */
function sashProfile(width: number, x: number): P2[] {
  const h = WINDOW.sash.depth / 2;
  return [
    [0, x - h],
    [width, x - h],
    [width, x + h - 0.08],
    [width - 0.07, x + h],
    [0.025, x + h],
    [0, x + h - 0.025],
  ];
}

/** 창짝 하나의 막대 넷: 선대 둘이 위아래로 끝까지, 윗·아랫막대가 그 사이 (선대의 깎은 모서리까지 들어가 서로 비스듬히 만난다) */
function sashBars(s: Sash): Geometry[] {
  const { stile, top, bottom, meeting } = WINDOW.sash;
  const front = s.meets === 'front' ? meeting : stile;
  const back = s.meets === 'back' ? meeting : stile;
  const bevel = 0.07;
  return [
    sweep(inward(sashProfile(front, s.x), s.y[0], 1), 0, 1, 2, s.z[0], s.z[1]),
    sweep(inward(sashProfile(back, s.x), s.y[1], -1), 0, 1, 2, s.z[0], s.z[1]),
    sweep(inward(sashProfile(bottom, s.x), s.z[0], 1), 0, 2, 1, s.y[0] + front - bevel, s.y[1] - back + bevel),
    sweep(inward(sashProfile(top, s.x), s.z[1], -1), 0, 2, 1, s.y[0] + front - bevel, s.y[1] - back + bevel),
  ];
}

/** 창 칠 부분 메시들의 모양 (판 좌표) */
function paintedParts(): Geometry[] {
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  const { frame } = WINDOW;
  const { casing, apron: apronHeight } = WINDOW_TRIM;
  const { sill } = WINDOW;
  const wall = WINDOW.wallX;
  const parts: Geometry[] = [];

  // 창틀: 윗틀·밑틀이 양옆 끝까지, 옆틀이 그 사이 (홈 바닥판 위에서 만난다)
  const profile = frameProfile();
  parts.push(
    sweep(inward(profile, z0, 1), 0, 2, 1, y0, y1),
    sweep(inward(profile, z1, -1), 0, 2, 1, y0, y1),
    sweep(inward(profile, y0, 1), 0, 1, 2, z0 + frame.base, z1 - frame.base),
    sweep(inward(profile, y1, -1), 0, 1, 2, z0 + frame.base, z1 - frame.base),
  );

  // 고정된 앞 짝 (움직이는 오른쪽 짝은 따로, `windowGeometries`의 `sashPaint`)
  parts.push(...sashBars(windowSashes()[1]));

  // 창턱: 벽 구멍 속 판(창틀 방 쪽 끝부터 벽 면까지)과 방으로 나온 앞이 둥근 판, 그 밑 받침 판
  const top = z0 + sill.rise;
  const low = top - sill.height;
  const xi = wall - frame.depth[0];
  parts.push(
    sweep(
      [
        [xi, low],
        [wall, low],
        [wall, top],
        [xi, top],
      ],
      0,
      2,
      1,
      y0,
      y1,
    ),
  );
  const p = sill.reach;
  const nose: P2[] = [
    [0, low],
    [p - 0.07, low],
    [p - 0.02, low + 0.03],
    [p, low + 0.09],
    [p, top - 0.07],
    [p - 0.02, top - 0.025],
    [p - 0.06, top],
    [0, top],
  ];
  parts.push(
    sweep(
      nose.map(([t, z]) => [wall + t, z] as P2),
      0,
      2,
      1,
      y0 - sill.overhang,
      y1 + sill.overhang,
    ),
  );
  const apron: P2[] = [
    [0, low - apronHeight],
    [0.07, low - apronHeight],
    [0.09, low - apronHeight + 0.03],
    [0.09, low],
    [0, low],
  ];
  parts.push(
    sweep(
      apron.map(([t, z]) => [wall + t, z] as P2),
      0,
      2,
      1,
      y0 - casing.width,
      y1 + casing.width,
    ),
  );

  // 방 쪽 몰딩 (n: 구멍 가장자리에서 바깥으로, t: 벽에서 나온 두께). 구멍 쪽이 얇고 바깥 끝에 턱이 선다
  const d = casing.depth;
  const w = casing.width;
  const side: P2[] = [
    [0, 0],
    [0, d - 0.07],
    [0.04, d - 0.045],
    [w - 0.18, d - 0.03],
    [w - 0.15, d],
    [w - 0.03, d],
    [w, d - 0.02],
    [w, 0],
  ];
  const onWall = (points: readonly P2[], edge: number, sign: 1 | -1) => points.map(([n, t]) => [wall + t, edge + sign * n] as P2);
  parts.push(sweep(onWall(side, y0, -1), 0, 1, 2, top, z1), sweep(onWall(side, y1, 1), 0, 1, 2, top, z1));
  // 윗 몰딩: 판 위에 앞으로 더 나온 처마 턱
  const head: P2[] = [
    [0, 0],
    [0, d - 0.03],
    [0.03, d],
    [w - 0.1, d],
    [w - 0.1, d + 0.03],
    [w - 0.07, d + 0.06],
    [w + 0.01, d + 0.06],
    [w + 0.04, d + 0.03],
    [w + 0.04, 0],
  ];
  const span = w + casing.headOverhang;
  parts.push(sweep(onWall(head, z1, 1), 0, 2, 1, y0 - span, y1 + span));
  return parts;
}

/** 유리: 창짝 가운데 두께에 방 쪽을 보는 판. 막대 속으로 조금 들어간다 */
function glassParts(sashes: readonly Sash[]): Geometry {
  const panes = sashes.map((sash) => {
    const g = sashGlass(sash);
    const m = 0.06;
    return sweep(
      [
        [sash.x - 0.01, g.y[0] - m],
        [sash.x + 0.01, g.y[0] - m],
        [sash.x + 0.01, g.y[1] + m],
        [sash.x - 0.01, g.y[1] + m],
      ],
      0,
      1,
      2,
      g.z[0] - m,
      g.z[1] + m,
    );
  });
  return mergeGeometries(panes);
}

/** 잠금쇠: 고정된 앞 창짝(안쪽 홈)의 겹친 선대 방 쪽 면에 붙은 둥근 판과 반달 손잡이 */
function lockParts(): Geometry {
  const sash = windowSashes()[1];
  const face = sash.x + WINDOW.sash.depth / 2;
  const y = sash.meets === 'front' ? sash.y[0] + WINDOW.sash.meeting / 2 : sash.y[1] - WINDOW.sash.meeting / 2;
  const z = sash.z[0] + WINDOW_TRIM.lockZ;
  const plate = roundedBoxGeometry({ width: 0.06, height: 0.2, depth: 0.62, segments: 1, radius: 0.025 }).translate(face + 0.03, y, z);
  // 반달 손잡이: 판 앞에 눕힌 반원판 (축 x), 아래로 끝이 늘어진 손잡이 꼭지
  const crescent = cylinderGeometry({
    radiusTop: 0.15,
    radiusBottom: 0.15,
    height: 0.05,
    radialSegments: 16,
    heightSegments: 1,
    openEnded: false,
    thetaStart: 0,
    thetaLength: Math.PI,
  })
    .rotateZ(Math.PI / 2)
    .rotateX(Math.PI / 2)
    .translate(face + 0.085, y, z + 0.06);
  const knob = roundedBoxGeometry({ width: 0.07, height: 0.09, depth: 0.3, segments: 1, radius: 0.03 }).translate(face + 0.095, y, z - 0.2);
  return mergeGeometries([plate, crescent, knob].map((g) => (g.index ? g.toNonIndexed() : g)));
}

/**
 * 창 모양 (재질별 하나씩, `lib/geometry`). 테스트도 쓴다.
 * 움직이는 오른쪽 짝(`sashPaint`·`sashGlass`)은 닫힌 자리에서 지어 두고 메시를 판 y로 옮긴다 (`sashSlide`).
 */
export function windowGeometries(): { paint: Geometry; glass: Geometry; metal: Geometry; sashPaint: Geometry; sashGlass: Geometry } {
  const [moving, fixed] = windowSashes(0);
  return {
    paint: mergeGeometries(paintedParts()),
    glass: glassParts([fixed]),
    metal: lockParts(),
    sashPaint: mergeGeometries(sashBars(moving)),
    sashGlass: glassParts([moving]),
  };
}

/** 칠 그림: 바랜 흰 칠에 u 방향(막대 길이)으로 옅은 붓 자국·나뭇결, 작은 얼룩과 칠 벗겨진 점 */
function drawPaint(): HTMLCanvasElement {
  // 저장본이 되는 캔버스에 덧그리지 않게 새 캔버스로 옮긴다 (덧그리면 재방문 때 붓 자국이 두 번 쌓인다)
  const canvas = newCanvas(SPECKLES.windowPaint.size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(drawSpeckle(SPECKLES.windowPaint), 0, 0);
  let seed = 17;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // 붓 자국·결: 가로로 길게, 살짝 물결치며 이어지는 옅은 줄 (그림 끝이 이어지게 위아래로 한 번 더 그린다)
  for (let i = 0; i < 70; i++) {
    const y = random() * 512;
    const shade = random() < 0.5 ? '70,58,40' : '255,252,240';
    ctx.strokeStyle = `rgba(${shade},${0.025 + random() * 0.05})`;
    ctx.lineWidth = 0.6 + random() * 1.8;
    const wave = random() * 3;
    const phase = random() * Math.PI * 2;
    for (const offset of [0, -512, 512]) {
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const yy = y + offset + Math.sin((x / 512) * Math.PI * 4 + phase) * wave;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }
  // 손때·먼지 얼룩과 칠이 벗겨진 작은 점
  for (let i = 0; i < 26; i++) {
    const x = random() * 512;
    const y = random() * 512;
    const r = 8 + random() * 26;
    const stain = ctx.createRadialGradient(x, y, 0, x, y, r);
    stain.addColorStop(0, `rgba(120,96,64,${0.04 + random() * 0.05})`);
    stain.addColorStop(1, 'rgba(120,96,64,0)');
    ctx.fillStyle = stain;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(150,120,88,${0.12 + random() * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(random() * 512, random() * 512, 0.8 + random() * 2.2, 0.5 + random() * 1.2, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * 끌어 여닫는 움직임 (2026-12-14 사용자 요청): 끄는 동안은 손을 단단한 용수철로 따라가고, 놓으면 남은 빠르기로 조금 미끄러지다
 * 마찰로 선다. 양 끝(닫힘·끝까지 열림)에 닿으면 멈춘다.
 */
export const SASH_MOTION = {
  /** 손을 따라가는 용수철 (rad/s, 임계 감쇠) */
  follow: 22,
  /** 놓은 뒤 빠르기가 줄어드는 몫 (1/s) */
  friction: 7,
  /** 놓을 때 이어 가는 가장 큰 빠르기 (열린 몫/s) */
  maxSpeed: 3,
  /** 이보다 느리면 선다 (열린 몫/s) */
  rest: 0.02,
} as const;

/** 열린 몫 (0 닫힘 ~ 1)과 빠르기 */
export interface SashState {
  open: number;
  speed: number;
  /** 끄는 손이 정한 목표. 없으면 놓은 것 */
  target: number | null;
}

/** 열린 몫을 `dt`초 움직인다 (`SASH_MOTION`). 아직 움직이면 true */
export function stepSash(state: SashState, dt: number): boolean {
  const { follow, friction, maxSpeed, rest } = SASH_MOTION;
  if (dt <= 0) return state.target !== null || Math.abs(state.speed) > rest;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    if (state.target !== null) {
      state.speed += (follow * follow * (state.target - state.open) - 2 * follow * state.speed) * h;
    } else {
      state.speed = Math.max(-maxSpeed, Math.min(maxSpeed, state.speed)) * Math.exp(-friction * h);
    }
    state.open += state.speed * h;
    if (state.open <= 0 || state.open >= 1) {
      state.open = Math.min(1, Math.max(0, state.open));
      state.speed = 0;
    }
  }
  if (state.target === null && Math.abs(state.speed) < rest) state.speed = 0;
  return state.target !== null ? Math.abs(state.target - state.open) > 1e-4 || Math.abs(state.speed) > rest : state.speed !== 0;
}

/** 미닫이 창 한 벌 scene 노드와 끌어 여닫기 */
export interface WindowNodes {
  readonly root: Node;
  /** 움직이는 오른쪽 짝 (열린 몫만큼 판 y로 옮긴다) */
  readonly sash: Node;
  /** 움직이는 짝 가운데가 닫힘(0)·끝까지 열림(1)일 때 자리 (창 그룹 좌표). 끄는 방향을 화면에서 잴 때 쓴다 */
  readonly track: readonly [Vector3, Vector3];
  /** 지금 열린 몫 (0 닫힘 ~ 1) */
  readonly open: number;
  /** 열린 몫 `target`으로 끈다 (0~1 밖은 끝에 맞춘다) */
  drag(target: number): void;
  /** 손을 놓는다 (남은 빠르기로 조금 미끄러진다) */
  release(): void;
  /** 움직임을 `dt`초 푼다. 아직 움직이면 true (움직인 노드는 `sash`) */
  update(dt: number): boolean;
}

/** 미닫이 창 한 벌 (판 좌표 그대로 둔다). 빛 배율은 방 벽과 같게 부르는 쪽이 준다. 편집기에서 고르지 않고 그림자를 드리우지 않는다 */
export function windowNodes(light: { boost: number; fill: number }): WindowNodes {
  const root = new Node('window');
  const shapes = windowGeometries();
  const paint = finishMaterial({ map: textureOf(drawPaint()), roughness: 0.48, bump: 0.00015, wear: 'painted', ...light });
  const metal = finishMaterial({ color: WINDOW_TRIM.metal, roughness: 0.32, surface: SURFACE_KINDS.metal, ...light });
  const { glass } = WINDOW_TRIM;
  const tint = linearHex(glass.color);
  const pane = homeSceneMaterial({
    baseColor: tint,
    roughness: glass.roughness,
    surface: SURFACE_KINDS.glass,
    wear: 'glass',
    metersPerUnit: DESK.metersPerUnit,
    opacity: glass.opacity,
  });
  const meshes = [new Mesh(shapes.paint, paint), new Mesh(shapes.metal, metal), new Mesh(shapes.glass, pane)];
  meshes[2].renderOrder = 1;
  // 움직이는 오른쪽 짝: 닫힌 자리에서 지은 칠·유리를 판 y로 옮긴다
  const sash = new Node('window-sash');
  const sashPaint = new Mesh(shapes.sashPaint, paint);
  const sashPane = new Mesh(shapes.sashGlass, pane);
  // 편집기의 노멀 보기는 면을 불투명하게 칠한다: 창밖이 보이게 유리만 뺀다 (`debugPlan.ts`)
  for (const mesh of [meshes[2], sashPane]) mesh.userData.debugClear = true;
  sashPane.renderOrder = 1;
  sash.add(sashPaint, sashPane);
  for (const mesh of [...meshes, sashPaint, sashPane]) mesh.castShadow = false;
  root.add(...meshes, sash);

  const center = (s: Sash) => new Vector3(s.x, (s.y[0] + s.y[1]) / 2, (s.z[0] + s.z[1]) / 2);
  const track = [center(windowSashes(0)[0]), center(windowSashes(1)[0])] as const;

  const state: SashState = { open: windowOpenAmount(), speed: 0, target: null };
  const apply = () => {
    setWindowOpenAmount(state.open);
    sash.setPosition(0, sashSlide(state.open), 0);
  };
  apply();
  return {
    root,
    sash,
    track,
    get open() {
      return state.open;
    },
    drag(target) {
      state.target = Math.min(1, Math.max(0, target));
    },
    release() {
      state.target = null;
    },
    update(dt) {
      if (state.target === null && state.speed === 0) return false;
      const moving = stepSash(state, dt);
      apply();
      return moving;
    },
  };
}

/**
 * 창을 끄는 고르기 판 (창 무리 좌표): 창 면 안쪽(판 x)에 선 창 구멍 크기의 직사각형. 그리지 않고 누르기만 한다
 * (three 길 `graphics/deskWindow.ts`의 `handle`과 같은 자리)
 */
export function windowHandleGeometry(): Geometry {
  const [y0, y1] = WINDOW.y;
  const [z0, z1] = WINDOW.z;
  const x = WINDOW.wallX - WINDOW.frame.depth[0];
  return new Geometry('window-handle').setAttribute('position', new Float32Array([x, y0, z0, x, y1, z0, x, y1, z1, x, y0, z0, x, y1, z1, x, y0, z1]), 3);
}
