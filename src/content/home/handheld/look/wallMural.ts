import { Geometry, mergeGeometries } from '../../../../lib/geometry';
import { createRandom } from '../../../../lib/math/random';
import { Mesh } from '../../../../lib/scene';
import { newCanvas } from '../../canvasArt';
import { ROOM } from './room';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';

/**
 * 벽 아래쪽을 두르는 파노라마 벽화 (2026-12-25 사용자 요청: 벽을 감싸는 파노라마 일러스트로 포스터·액자를 줄인 벽의 빈 아래쪽을 채우기, 후보 중 B 레트로 SF 도시).
 * 창 벽 → 뒤 벽 → 오른쪽 벽을 한 장의 긴 그림(둘레 순서대로)에 그리고 벽 셋에 이어 입힌다. 그림 위쪽은 투명하게 비워 스카이라인 윤곽만 남는다
 * (재질이 `alphaTest`로 자른다). 건물은 두 겹이고 창에 불이 켜져 있으며 몇 군데 네온 간판과 안테나가 있다. 모두 지어낸 그림이고 리소스는 없다.
 * 높이는 바닥(`ROOM.floor`)에서 `MURAL.top`까지다. 포스터·액자·선반은 벽에서 `MURAL.gap`보다 더 띄워 이 위에 얹힌다.
 */
export const MURAL = {
  /** 그림 크기 (px): 둘레 한 바퀴 × 높이 */
  width: 4096,
  height: 328,
  /** 띠 윗끝 높이 (판 좌표 z) */
  top: -1.2,
  /** 벽에서 띄운 거리 */
  gap: 0.006,
  seed: 2512,
  /** 그림에 곱하는 밝기 (선형): 저녁 방에서 벽 그림이 튀지 않게 눌러 둔다 */
  brightness: 0.75,
} as const;

/** 벽 셋: 그림 안 둘레 순서, 보는 사람 기준 왼쪽 끝 → 오른쪽 끝, 안쪽 법선. 판 좌표 (x, y) */
interface Run {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly normal: readonly [number, number];
}

export const MURAL_RUNS = (): readonly Run[] => [
  // 창 벽: 앞 → 뒤 (보는 사람 오른쪽이 +y)
  { from: [ROOM.left, ROOM.front], to: [ROOM.left, ROOM.back], normal: [1, 0] },
  // 뒤 벽: 왼쪽 → 오른쪽
  { from: [ROOM.left, ROOM.back], to: [ROOM.right, ROOM.back], normal: [0, -1] },
  // 오른쪽 벽: 뒤 → 앞
  { from: [ROOM.right, ROOM.back], to: [ROOM.right, ROOM.front], normal: [-1, 0] },
];

const length = (r: Run) => Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]);

/** 벽 셋을 이어 붙인 띠 메시 하나 (그림은 둘레 길이에 비례해 나눠 쓴다) */
export function muralGeometry(): Geometry {
  const runs = MURAL_RUNS();
  const total = runs.reduce((sum, r) => sum + length(r), 0);
  const z0 = ROOM.floor;
  const z1 = MURAL.top;
  let at = 0;
  const parts = runs.map((r) => {
    const u0 = at / total;
    at += length(r);
    const u1 = at / total;
    const [nx, ny] = r.normal;
    const p = (t: number, z: number): [number, number, number] => [
      r.from[0] + (r.to[0] - r.from[0]) * t + nx * MURAL.gap,
      r.from[1] + (r.to[1] - r.from[1]) * t + ny * MURAL.gap,
      z,
    ];
    const corners = [p(0, z0), p(1, z0), p(1, z1), p(0, z1)];
    const geometry = new Geometry();
    geometry.setAttribute('position', new Float32Array(corners.flat()), 3);
    geometry.setAttribute('normal', new Float32Array([nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0]), 3);
    geometry.setAttribute('uv', new Float32Array([u0, 0, u1, 0, u1, 1, u0, 1]), 2);
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return geometry.toNonIndexed();
  });
  return mergeGeometries(parts);
}

/** 둘레 한 바퀴 그림 (위쪽 투명). 왼쪽 끝과 오른쪽 끝은 이어지지 않는 벽 끝이다 */
export function drawMural(): HTMLCanvasElement {
  const { width: W, height: H, seed } = MURAL;
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  const rand = createRandom(seed);
  const range = (a: number, b: number) => a + rand() * (b - a);
  // 색은 "화면에 보일 색"이다. 방 빛이 붉어 어두운 색이 뭉개지므로 한 단계 밝고 덜 붉게 고른다
  const layers = [
    { color: '#b85c7c', glow: '#d98aa0', min: 0.5, max: 0.92, wmin: 36, wmax: 92, lit: 0.1, size: 5 },
    { color: '#54417c', glow: '#7a64a2', min: 0.26, max: 0.66, wmin: 44, wmax: 118, lit: 0.34, size: 6 },
  ];
  const neon = ['#8fe0d0', '#ff9fb8', '#ffd27a'];
  for (const layer of layers) {
    let x = -rand() * 40;
    while (x < W) {
      const w = range(layer.wmin, layer.wmax);
      const h = range(layer.min, layer.max) * H;
      const top = H - h;
      g.fillStyle = layer.color;
      g.fillRect(x, top, w + 1, h);
      // 윗부분 밝은 모서리
      g.fillStyle = layer.glow;
      g.fillRect(x, top, w + 1, 4);
      // 옥상 소품: 안테나, 물탱크, 계단 얹은 윗단
      const roof = rand();
      g.fillStyle = layer.color;
      if (roof < 0.25) {
        const ax = x + w * range(0.3, 0.7);
        g.fillRect(ax, top - range(14, 34), 3, 40);
        g.fillRect(ax - 4, top - 10, 11, 3);
      } else if (roof < 0.45) {
        g.fillRect(x + w * 0.2, top - 12, w * 0.4, 12);
      } else if (roof < 0.6) {
        g.fillRect(x + w * 0.1, top - 8, w * 0.8, 8);
      }
      // 불 켜진 창
      const cols = Math.max(2, Math.floor(w / (layer.size * 2.6)));
      const rows = Math.floor((h - 12) / (layer.size * 2.8));
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          if (rand() > layer.lit) continue;
          g.fillStyle = rand() < 0.12 ? neon[Math.floor(rand() * neon.length)] : '#ffd98a';
          g.fillRect(x + (c + 0.5) * (w / cols) - layer.size / 2, top + 12 + r * layer.size * 2.8, layer.size, layer.size * 1.4);
        }
      // 네온 간판 (앞 겹만)
      if (layer.size === 6 && rand() < 0.16) {
        g.fillStyle = neon[Math.floor(rand() * neon.length)];
        g.fillRect(x + w * 0.15, top + range(16, h * 0.5), 5, range(24, 52));
      }
      x += w + range(0, 6);
    }
  }
  // 길바닥 띠: 맨 아래는 둘 다 가린다
  g.fillStyle = '#3a2d5a';
  g.fillRect(0, H - 10, W, 10);
  g.fillStyle = '#ffd27a';
  for (let x = 0; x < W; x += 64) g.fillRect(x + 12, H - 6, 28, 2);
  return canvas;
}

/** 벽화 메시 (방의 벽 모양에 맞춘 판 좌표) */
export function muralMesh(): Mesh {
  // 빛을 받지 않는 그린 벽: 창빛이 닿지 않는 낮은 벽에서 방 빛에 묻혀 검게 되지 않는다. 알파로 윗쪽 윤곽을 섞는다
  const material = homeUnlitMaterial({
    map: canvasImage(drawMural(), { anisotropy: 8, label: 'wall mural' }),
    color: [MURAL.brightness, MURAL.brightness, MURAL.brightness],
    toneMapped: false,
    transparent: true,
    label: 'wall mural',
  });
  const mesh = new Mesh(muralGeometry(), material, 'wallMural');
  mesh.castShadow = false;
  mesh.userData.pickable = false;
  return mesh;
}
