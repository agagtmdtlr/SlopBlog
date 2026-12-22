import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '../../../lib/math';
import { DESK_LAYOUT } from './deskLayout';
import { BODY, MODEL_SCALE, POSE } from './layout';
import LAYOUT_DATA from './layout.json';
import {
  CRT,
  DECAL_ATLAS,
  DECAL_FACES,
  MONITOR_DECALS,
  NOTE_LINES,
  NOTES,
  STICKERS,
  buildDecalGeometry,
  cellUv,
  noteCorners,
  stickerCorners,
  type DecalFace,
  type DecalSet,
  type NoteSpot,
} from './look/monitorDecals';

// 소품의 모양과 서로 닿는지는 떠 둔 자리(`layoutSample.json`)로 본다. 실제 자리는 사용자가 편집기로 옮겨 바로 반영하는 값이라
// 어떻게 놓아도 배포를 막지 않는다 (`layoutFile.test.ts`가 파일 꼴만 본다, docs/lib/sceneObjects.md "테스트와 실제 자리")
vi.mock('./layout.json', () => import('./layoutSample.json'));

type P = [number, number];

/** 두 볼록 다각형이 겹치는지 (나누는 축 검사, 닿기만 하면 안 겹침) */
function overlaps(a: P[], b: P[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x0, y0] = poly[i];
      const [x1, y1] = poly[(i + 1) % poly.length];
      const n: P = [y0 - y1, x1 - x0];
      const project = (q: P[]) => q.map(([x, y]) => x * n[0] + y * n[1]);
      const pa = project(a);
      const pb = project(b);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  }
  return true;
}

const rect = (x: readonly [number, number], y: readonly [number, number]): P[] => [
  [x[0], y[0]],
  [x[1], y[0]],
  [x[1], y[1]],
  [x[0], y[1]],
];

/** 모니터 좌표 점 (면 좌표 → 미터) */
function onFace(face: DecalFace, [a, b]: readonly [number, number]): Vector3 {
  return new Vector3(...face.origin).addScaledVector(new Vector3(...face.u), a).addScaledVector(new Vector3(...face.v), b);
}

/** 메인 카메라 자리를 그 모니터 그룹 좌표(미터)로 (책상 판은 `POSE.tiltX`만큼 눕혀 있다, `deskScene.ts`) */
function cameraIn(id: string): Vector3 {
  const floorZ = -BODY.depth * MODEL_SCALE - 0.002;
  const [x, y, turn, scale, lift] = DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
  return new Vector3(...LAYOUT_DATA.camera.position)
    .applyAxisAngle(new Vector3(1, 0, 0), POSE.tiltX)
    .sub(new Vector3(x, y, floorZ + lift))
    .applyAxisAngle(new Vector3(0, 0, 1), -turn)
    .multiplyScalar(0.09 / scale);
}

const sets = Object.entries(MONITOR_DECALS) as [string, DecalSet][];
const allStickers = sets.flatMap(([id, set]) => set.stickers.map((spot) => ({ id, spot })));

describe('모니터 스티커·포스트잇 자리', () => {
  it('자리가 있는 모니터는 배치 파일의 모니터다', () => {
    for (const [id] of sets) expect(DESK_LAYOUT.objects.find((o) => o.id === id)?.kind).toBe('monitor');
  });

  it('스티커는 붙은 면의 판판한 자리 안에 있다', () => {
    for (const { spot } of allStickers) {
      const face: DecalFace = DECAL_FACES[spot.face];
      for (const [a, b] of stickerCorners(spot)) expect(face.flat(a, b), `${spot.art} (${a.toFixed(3)}, ${b.toFixed(3)})`).toBe(true);
    }
  });

  it('앞면 스티커는 화면 둘레 비탈과 버튼을 가리지 않는다', () => {
    const { opening, controls } = CRT;
    const keepOut = [rect([-opening.halfWidth, opening.halfWidth], [opening.bottom, opening.top]), ...controls.map((c) => rect(c.x, c.z))];
    for (const { spot } of allStickers.filter(({ spot }) => spot.face === 'front')) {
      for (const area of keepOut) expect(overlaps(stickerCorners(spot), area), spot.art).toBe(false);
    }
  });

  it('윗면 스티커는 환기구와 태엽 로봇 자리(가운데)를 비킨다', () => {
    const { vents, tube } = CRT;
    // 면 좌표 b는 몸통 앞 모서리에서 뒤로 잰 거리다. 로봇은 환기구 위 가운데에 선다 (`deskRobot.ts`)
    const keepOut = rect([-vents.halfWidth, vents.halfWidth], [vents.y[0] - tube.front.y, vents.y[1] - tube.front.y]);
    for (const { spot } of allStickers.filter(({ spot }) => spot.face === 'tubeTop')) expect(overlaps(stickerCorners(spot), keepOut), spot.art).toBe(false);
  });

  it('같은 모니터 같은 면의 스티커끼리, 포스트잇끼리 겹치지 않는다', () => {
    for (const [, set] of sets) {
      set.stickers.forEach((a, i) =>
        set.stickers.slice(i + 1).forEach((b) => {
          if (a.face === b.face) expect(overlaps(stickerCorners(a), stickerCorners(b)), `${a.art}·${b.art}`).toBe(false);
        }),
      );
      set.notes.forEach((a, i) => set.notes.slice(i + 1).forEach((b) => expect(overlaps(noteCorners(a), noteCorners(b)), `${a.art}·${b.art}`).toBe(false)));
      for (const note of set.notes) {
        for (const sticker of set.stickers.filter((s) => s.face === 'front')) expect(overlaps(noteCorners(note), stickerCorners(sticker))).toBe(false);
      }
    }
  });

  it('포스트잇은 화면 유리를 가리지 않고, 끈끈이 띠는 베젤 위에 붙는다', () => {
    const { glass, bezel } = CRT;
    const glassRect = rect([-glass.halfWidth, glass.halfWidth], [glass.bottom, glass.top]);
    for (const [, set] of sets) {
      for (const note of set.notes) {
        expect(overlaps(noteCorners(note), glassRect), note.art).toBe(false);
        // 위 두 귀 중 적어도 하나는 베젤 앞면 안 (허공에만 붙은 쪽지는 없다)
        const top = noteCorners(note).slice(2);
        expect(top.some(([x, z]) => Math.abs(x) < bezel.halfWidth && z < bezel.top && z > bezel.bottom), note.art).toBe(true);
        expect(note.stick).toBeLessThan(NOTES[note.art].size / 2);
      }
    }
  });

  it('메인 카메라에서 보이는 면에 붙었고, 포스트잇·베젤에 가리지 않는다', () => {
    for (const [id, set] of sets) {
      const camera = cameraIn(id);
      // 가리는 것: 포스트잇(앞면 바로 앞의 판)과 베젤 앞 상자
      const notes = set.notes.map((note) => ({ note, corners: noteCorners(note) }));
      const { bezel } = CRT;
      const blocked = (from: Vector3, self?: NoteSpot) => {
        const dir = camera.clone().sub(from);
        // 앞면 판(y = 앞면)과 만나는 곳
        const t = (bezel.front - from.y) / dir.y;
        if (t > 1e-6 && t < 1) {
          const hit = from.clone().addScaledVector(dir, t);
          const p: P = [hit.x, hit.z];
          for (const { note, corners } of notes) if (note !== self && overlaps([p, [p[0] + 1e-5, p[1]], [p[0], p[1] + 1e-5]], corners)) return true;
        }
        // 베젤 상자의 오른쪽 옆면 (x = 반폭)
        const s = (bezel.halfWidth - from.x) / dir.x;
        if (s > 1e-6 && s < 1) {
          const hit = from.clone().addScaledVector(dir, s);
          if (hit.y > bezel.front && hit.y < bezel.front + 0.05 && hit.z > bezel.bottom && hit.z < bezel.top) return true;
        }
        return false;
      };
      const samples = [-0.3, 0, 0.3].flatMap((x) => [-0.3, 0, 0.3].map((y) => [x, y] as P));
      for (const spot of set.stickers) {
        const face: DecalFace = DECAL_FACES[spot.face];
        const [w, h] = STICKERS[spot.art].size;
        for (const [sx, sy] of samples) {
          const a = spot.at[0] + sx * w * Math.cos(spot.turn) - sy * h * Math.sin(spot.turn);
          const b = spot.at[1] + sx * w * Math.sin(spot.turn) + sy * h * Math.cos(spot.turn);
          const point = onFace(face, [a, b]);
          expect(camera.clone().sub(point).dot(new Vector3(...face.normal)), `${id} ${spot.art}`).toBeGreaterThan(0);
          expect(blocked(point), `${id} ${spot.art} (${sx}, ${sy})`).toBe(false);
        }
      }
      for (const { note, corners } of notes) {
        const [cx, cz] = corners.reduce(([x, z], [a, b]) => [x + a / 4, z + b / 4], [0, 0]);
        expect(blocked(new Vector3(cx, bezel.front - 0.001, cz), note), `${id} ${note.art}`).toBe(false);
      }
    }
  });

  it('스티커 그림·뒷면·포스트잇 칸이 겹치지 않고 그림 안에 있다', () => {
    const cells = [...Object.values(STICKERS).flatMap((s) => [s.cell, s.back]), ...Object.values(NOTES).map((n) => n.cell)];
    expect(new Set(cells).size).toBe(cells.length);
    for (const cell of cells) {
      expect(cell).toBeGreaterThanOrEqual(0);
      expect(cell).toBeLessThan(DECAL_ATLAS.columns * DECAL_ATLAS.rows);
    }
    for (const sticker of Object.values(STICKERS)) {
      const [u0, v0, u1, v1] = cellUv(sticker.cell, sticker.size[0] / sticker.size[1]);
      // 그림 칸의 가로세로 비가 스티커 비와 같다
      const W = DECAL_ATLAS.columns;
      const H = DECAL_ATLAS.rows;
      expect(((u1 - u0) * W) / ((v1 - v0) * H)).toBeCloseTo(sticker.size[0] / sticker.size[1], 5);
    }
  });
});

describe('모니터 스티커·포스트잇 모양', () => {
  it('모니터 한 대가 삼각형 몇천 개 안이고, uv는 그림 안이다', () => {
    for (const [id, set] of sets) {
      const geometry = buildDecalGeometry(set);
      const triangles = geometry.index!.length / 3;
      expect(triangles, id).toBeLessThan(3000);
      const uv = geometry.attribute('uv');
      for (let i = 0; i < uv.count; i++) {
        expect(uv.get(i, 0)).toBeGreaterThanOrEqual(0);
        expect(uv.get(i, 0)).toBeLessThanOrEqual(1);
        expect(uv.get(i, 1)).toBeGreaterThanOrEqual(0);
        expect(uv.get(i, 1)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('들뜬 귀와 말린 포스트잇은 면에서 바깥으로만 뜨고, 붙은 곳은 면에 딱 붙는다', () => {
    for (const [, set] of sets) {
      const geometry = buildDecalGeometry(set);
      const position = geometry.attribute('position');
      let index = 0;
      const heights = (face: DecalFace, count: number) => {
        const n = new Vector3(...face.normal);
        const o = new Vector3(...face.origin);
        const out: number[] = [];
        for (let i = 0; i < count; i++, index++) out.push(new Vector3(position.get(index, 0), position.get(index, 1), position.get(index, 2)).sub(o).dot(n));
        return out;
      };
      for (const spot of set.stickers) {
        const grid = spot.peel ? 81 : 4;
        const front = heights(DECAL_FACES[spot.face], grid);
        expect(Math.min(...front)).toBeGreaterThan(0);
        expect(Math.min(...front)).toBeLessThan(0.001);
        if (spot.peel) {
          // 들뜬 귀는 몇 mm 떠 있다
          expect(Math.max(...front)).toBeGreaterThan(0.002);
          expect(Math.max(...front)).toBeLessThan(0.02);
          heights(DECAL_FACES[spot.face], grid);
        }
      }
      for (const note of set.notes) {
        const front = heights(DECAL_FACES.front, 27);
        expect(Math.min(...front)).toBeGreaterThan(0);
        expect(Math.max(...front)).toBeGreaterThan(0.002);
        expect(Math.max(...front)).toBeLessThan(0.03);
        heights(DECAL_FACES.front, 27);
        void note;
      }
      expect(index).toBe(position.count);
    }
  });
});

describe('포스트잇 글씨', () => {
  it('계정·메일·번호는 지어낸 값이다 (예시 도메인, 쓰지 않는 010-0000 번호)', () => {
    const text = Object.values(NOTE_LINES).flatMap((note) => [note.title, ...note.lines.map(([line]) => line)]);
    const emails = text.join(' ').match(/[\w.]+@[\w.]+/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    for (const email of emails) expect(email.endsWith('@example.com')).toBe(true);
    const phones = text.join(' ').match(/\d{2,3}-\d{3,4}-\d{4}/g) ?? [];
    expect(phones.length).toBeGreaterThan(0);
    for (const phone of phones) expect(phone.startsWith('010-0000-')).toBe(true);
  });

  it('포스트잇마다 글씨가 있다', () => {
    for (const art of Object.keys(NOTES) as (keyof typeof NOTES)[]) expect(NOTE_LINES[art].lines.length).toBeGreaterThan(1);
  });
});

