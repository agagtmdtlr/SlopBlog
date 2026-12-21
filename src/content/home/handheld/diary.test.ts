import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { DESK_LAYOUT } from './deskLayout';
import LAYOUT_DATA from './layout.json';
import { BODY, MODEL_SCALE, POSE } from './layout';
import { DESK_EDGES } from './graphics/studentDesk';
import { DIARY, diaryCorners, diaryGeometry, diaryTop } from './graphics/deskDiary';
import { diarySurface, onDiary, onMat } from './graphics/deskObjects';
import { STATIONERY } from './graphics/deskStationery';

// 소품의 모양과 서로 닿는지는 떠 둔 자리(`layoutSample.json`)로 본다. 실제 자리는 사용자가 편집기로 옮겨 바로 반영하는 값이라
// 어떻게 놓아도 배포를 막지 않는다 (`layoutFile.test.ts`가 파일 꼴만 본다, docs/lib/sceneObjects.md "테스트와 실제 자리")
vi.mock('./layout.json', () => import('./layoutSample.json'));

// 포켓 다이어리와 그 위 연필·지우개 (2026-12-13 사용자 요청, docs/content/home/diary.md)

const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
/** 놓인 물건 제 좌표 → 책상 판 */
const toDesk = (id: string, x: number, y: number) => {
  const [cx, cy, turn, scale] = spotOf(id);
  return { x: cx + scale * (Math.cos(turn) * x - Math.sin(turn) * y), y: cy + scale * (Math.sin(turn) * x + Math.cos(turn) * y) };
};
/** 책상 판 → 놓인 물건 제 좌표 (크기로 나눈다) */
const toLocal = (id: string, x: number, y: number) => {
  const [ox, oy, turn, scale] = spotOf(id);
  const dx = (x - ox) / scale;
  const dy = (y - oy) / scale;
  return { x: Math.cos(turn) * dx + Math.sin(turn) * dy, y: -Math.sin(turn) * dx + Math.cos(turn) * dy };
};
/** (x, y)가 가운데 (cx, cy), 돌림 turn, 반폭 hw·hd인 네모 안인지 */
const inRect = (x: number, y: number, cx: number, cy: number, turn: number, hw: number, hd: number) => {
  const dx = x - cx;
  const dy = y - cy;
  return Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) < hw && Math.abs(-dx * Math.sin(turn) + dy * Math.cos(turn)) < hd;
};
/** 표지 둘레를 고루 짚은 점 (책상 판) */
const outline = () => {
  const corners = diaryCorners();
  return corners.flatMap((p, i) => {
    const q = corners[(i + 1) % corners.length];
    return Array.from({ length: 12 }, (_, k) => toDesk('diary', p.x + ((q.x - p.x) * k) / 12, p.y + ((q.y - p.y) * k) / 12));
  });
};
/** 놓인 연필 몸 위 점들 (가는 막대라 길이를 따라 짚는다) */
const pencilPoints = () => Array.from({ length: 21 }, (_, k) => toDesk('pencil', -STATIONERY.loosePencil / 2 + (STATIONERY.loosePencil * k) / 20, 0));
/** 놓인 지우개 네 귀퉁이 */
const eraserPoints = () => {
  const { width, depth } = STATIONERY.eraser;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => toDesk('eraser', (sx * width) / 2, (sy * depth) / 2));
};

describe('포켓 다이어리', () => {
  it('바닥이 z 0에 닿고, 표지 위 높이는 diaryTop이며, 가름끈만 바닥 아래로 늘어진다', () => {
    const geometry = diaryGeometry();
    const position = geometry.attribute('position');
    let bottom = Infinity;
    let coverMinZ = Infinity;
    let coverMaxZ = -Infinity;
    let lowest = Infinity;
    for (let i = 0; i < position.count; i++) {
      const x = position.get(i, 0);
      const y = position.get(i, 1);
      const z = position.get(i, 2);
      lowest = Math.min(lowest, z);
      // 앞으로 늘어진 가름끈을 뺀 가장 낮은 곳
      if (y >= -DIARY.length / 2 - DIARY.band.thickness - 1e-6) bottom = Math.min(bottom, z);
      // 표지와 그것을 감은 고무줄
      if (Math.abs(x) <= DIARY.width / 2 + 1e-6 && Math.abs(y) <= DIARY.length / 2 + DIARY.band.thickness + 1e-6) {
        coverMinZ = Math.min(coverMinZ, z);
        coverMaxZ = Math.max(coverMaxZ, z);
      }
      // 가름끈 말고는 표지 밖으로 고무줄 두께보다 나오지 않는다
      if (y > -DIARY.length / 2 - DIARY.band.thickness - 1e-6) expect(Math.abs(x)).toBeLessThanOrEqual(DIARY.width / 2 + 1e-6);
    }
    expect(bottom).toBeCloseTo(0, 6);
    expect(coverMinZ).toBeCloseTo(0, 6);
    expect(coverMaxZ).toBeCloseTo(diaryTop(), 6);
    expect(lowest).toBeLessThan(-DIARY.ribbon.drop / 2);
    // 높이 약 1.5cm
    expect(diaryTop() * 9).toBeCloseTo(1.5, 0);
    // 그리기 하나에 삼각형 몇 개뿐이다
    expect(position.count / 3).toBeLessThan(200);
  });

  it('배치 파일 자리에서 책상 위(앞 끝에 2cm 안으로 걸침)에 있고, 가름끈은 책상 앞 끝 밖으로 늘어진다', () => {
    const [dx, dy, , scale, lift] = spotOf('diary');
    expect(lift ?? 0).toBe(0);
    expect(onMat(dx, dy, spotOf('deskMat'))).toBe(false);
    for (const { x, y } of outline()) {
      const at = `(${x.toFixed(2)}, ${y.toFixed(2)})`;
      expect(x, at).toBeGreaterThan(DESK_EDGES.left);
      expect(x, at).toBeLessThan(DESK_EDGES.right);
      expect(y, at).toBeLessThan(DESK_EDGES.back);
      expect(y, at).toBeGreaterThan(DESK_EDGES.front - 0.2);
    }
    // 무게 중심은 책상 위에 넉넉히 있다
    expect(dy - (DIARY.length * scale) / 2).toBeGreaterThan(DESK_EDGES.front - 0.2);
    expect(dy).toBeGreaterThan(DESK_EDGES.front + (DIARY.length * scale) / 4);
    // 가름끈 끝은 책상 앞 끝 밖에 있어 책상을 뚫지 않고 늘어진다
    const ribbon = toDesk('diary', DIARY.ribbon.x, -DIARY.length / 2 - DIARY.ribbon.out);
    expect(ribbon.y).toBeLessThan(DESK_EDGES.front - 0.03);
  });

  it('라디오·디스크 무더기·게임 컨트롤러·이어폰·연필꽂이와 겹치지 않는다', async () => {
    const { RADIO } = await import('./graphics/deskRadio');
    const { discPileItems } = await import('./graphics/deskDiscs');
    const { gamepadGeometry } = await import('./graphics/deskGamepad');
    const margin = 0.02;
    const pile = discPileItems(spotOf('discs') as [number, number, number, number, number]);
    const [ex, ey, eturn, escale] = spotOf('earphones');
    const [cx, cy] = spotOf('pencilCup');
    for (const { x, y } of outline()) {
      const at = `(${x.toFixed(2)}, ${y.toFixed(2)})`;
      // 라디오 바닥 네모 (원점은 몸통 바닥 앞 가장자리 가운데)와 앞으로 나온 손잡이 둘
      const r = toLocal('radio', x, y);
      const inBody = Math.abs(r.x) < RADIO.width / 2 + margin && r.y > -margin && r.y < RADIO.depth + margin;
      const inKnob = RADIO.knob.x.some((kx) => Math.abs(r.x - kx) < RADIO.knob.radius + margin && r.y > -RADIO.knob.length - margin && r.y < 0);
      expect(inBody || inKnob, `라디오 ${at}`).toBe(false);
      for (const item of pile) {
        const hit =
          item.shape.kind === 'box'
            ? inRect(x, y, item.x, item.y, item.turn, item.shape.width / 2 + margin, item.shape.depth / 2 + margin)
            : Math.hypot(x - item.x, y - item.y) < item.shape.radius + margin;
        expect(hit, `디스크 무더기 ${at}`).toBe(false);
      }
      expect(inRect(x, y, ex, ey, eturn, (1.58 / 2) * escale, (1.25 / 2) * escale), `이어폰 ${at}`).toBe(false);
      expect(Math.hypot(x - cx, y - cy), `연필꽂이 ${at}`).toBeGreaterThan(STATIONERY.cup.top);
    }
    // 게임 컨트롤러(줄·플러그까지)의 점은 표지 밖에 있다
    const geometry = gamepadGeometry();
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i += 3) {
      const p = toDesk('gamepad', position.getX(i), position.getY(i));
      const d = toLocal('diary', p.x, p.y);
      const inside = Math.abs(d.x) < DIARY.width / 2 + margin && Math.abs(d.y) < DIARY.length / 2 + margin;
      expect(inside, `게임 컨트롤러 (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBe(false);
    }
    geometry.dispose();
  });

  it('연필·지우개는 표지 위에 있어 표지 윗면 높이로 들리고, 서로·고무줄과 닿지 않는다', () => {
    const diary = spotOf('diary');
    const scale = diary[3];
    for (const id of ['pencil', 'eraser'] as const) {
      const [x, y, , , lift] = spotOf(id);
      expect(lift ?? 0, id).toBe(0);
      expect(onDiary(x, y, diary), id).toBe(true);
    }
    // 장패드 밖, 들어 올림 0이므로 표지 윗면 = 다이어리 두께
    expect(diarySurface(diary, spotOf('deskMat'))).toBeCloseTo(diaryTop() * scale, 6);
    // 연필 몸과 지우개는 표지 안에 있다 (연필 촉·끝이 표지 끝에서 조금 나와도 된다)
    for (const p of pencilPoints()) {
      const d = toLocal('diary', p.x, p.y);
      expect(Math.abs(d.x), `연필 ${d.x.toFixed(2)}`).toBeLessThan(DIARY.width / 2 + 0.02);
      expect(Math.abs(d.y), `연필 ${d.y.toFixed(2)}`).toBeLessThan(DIARY.length / 2 + 0.02);
    }
    const bandX = DIARY.width / 2 - DIARY.band.fromEdge;
    for (const p of eraserPoints()) {
      const d = toLocal('diary', p.x, p.y);
      expect(Math.abs(d.x), `지우개 ${d.x.toFixed(2)}`).toBeLessThan(DIARY.width / 2);
      expect(Math.abs(d.y), `지우개 ${d.y.toFixed(2)}`).toBeLessThan(DIARY.length / 2);
      // 고무줄 위에 걸치지 않아 평평하게 눕는다
      expect(d.x, `지우개 ${d.x.toFixed(2)}`).toBeLessThan(bandX - DIARY.band.width / 2);
    }
    // 연필 몸(반지름만큼 두께)과 지우개가 겹치지 않는다
    const [ex, ey, eturn] = spotOf('eraser');
    const { width, depth } = STATIONERY.eraser;
    for (const p of pencilPoints()) {
      const r = STATIONERY.pencil.radius;
      expect(inRect(p.x, p.y, ex, ey, eturn, width / 2 + r, depth / 2 + r), `연필·지우개 (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBe(false);
    }
  });

  it('메인 카메라 화면 안에 보인다', () => {
    const { camera: c } = LAYOUT_DATA as { camera: { fovY: number; position: number[]; target: number[] } };
    const camera = new PerspectiveCamera(c.fovY, 16 / 9, 0.1, 200);
    camera.position.set(c.position[0], c.position[1], c.position[2]);
    camera.lookAt(c.target[0], c.target[1], c.target[2]);
    camera.updateMatrixWorld();
    const floorZ = -BODY.depth * MODEL_SCALE - 0.002;
    const z = floorZ + diaryTop();
    for (const corner of diaryCorners()) {
      const d = toDesk('diary', corner.x, corner.y);
      // 책상 판 → 월드 (뿌리는 x축으로 −tiltX 돌았다)
      const world = new Vector3(d.x, d.y * Math.cos(POSE.tiltX) + z * Math.sin(POSE.tiltX), -d.y * Math.sin(POSE.tiltX) + z * Math.cos(POSE.tiltX));
      const ndc = world.project(camera);
      expect(Math.abs(ndc.x), `x ${ndc.x.toFixed(2)}`).toBeLessThan(0.95);
      expect(Math.abs(ndc.y), `y ${ndc.y.toFixed(2)}`).toBeLessThan(0.95);
    }
  });
});
