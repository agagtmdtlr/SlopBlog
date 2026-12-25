import { boxGeometry, mergeGeometries, planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { newCanvas } from '../../canvasArt';
import { canvasImage } from './canvasImage';
import { homeUnlitMaterial } from './homeUnlit';
import { ROOM } from './room';

/**
 * 뒤 벽의 따뜻한 간접 조명 띠 (2026-12-25 사용자 요청: 밋밋한 모니터 뒤 벽을 보내 준 이미지처럼).
 * 천장 바로 밑 벽을 따라 한 줄(`cornerLightNodes`, 방에 붙박이)과 벽 선반 밑 한 줄(`shelfLightNode`, 선반과 함께 움직인다)이다.
 * 광원은 더하지 않는다: 공용 PBR의 판 광원 세 자리(`MAX_PANEL_LIGHTS`)를 모니터 둘과 천장 등이 다 쓴다. 대신 스스로 빛나는 띠와,
 * 띠에서 멀어질수록 어두워지는 빛 그림을 벽 앞에 더하기로 얹는다.
 * 빛 그림 판은 벽에 붙은 종이보다는 앞, 액자 테·타공판보다는 뒤에 있다. 띠는 메시 하나, 빛 그림은 메시 하나이고 그림자는 없다.
 */
export const WALL_GLOW = {
  /** 띠 색 (선형, 톤 매핑 뒤 값이라 그대로 보인다) */
  strip: [1, 0.72, 0.36] as const,
  /** 벽에 번지는 빛 (선형). 더하기는 화면 색(sRGB)에서 일어나 적은 값도 밝게 보인다 */
  wash: [0.2, 0.055, 0.006] as const,
  /** 천장 띠: 천장에서 내린 거리, 띠 높이·두께, 벽과 천장에 번지는 길이 */
  corner: { drop: 0.16, height: 0.09, depth: 0.12, wall: 6.4, ceiling: 3 },
  /** 선반 띠: 띠 높이·두께, 밑으로 번지는 길이 */
  shelf: { height: 0.07, depth: 0.12, wall: 3.6 },
  /** 벽에서 띄운 거리 (포스터 무더기의 가장 앞 장보다 앞) */
  gap: 0.15,
  /** 빛 그림 크기 (px) */
  canvas: [4, 256] as const,
} as const;

let stripMaterial: Material | null = null;
let washMaterial: Material | null = null;
/** 띠 재질과 번지는 빛 재질 (두 곳이 함께 쓴다) */
const strip = (): Material => (stripMaterial ??= homeUnlitMaterial({ color: WALL_GLOW.strip, toneMapped: false, label: 'wall light strip' }));
const wash = (): Material =>
  (washMaterial ??= homeUnlitMaterial({
    color: WALL_GLOW.wash,
    toneMapped: false,
    map: canvasImage(drawWash(), { mipmaps: false, label: 'wall light wash' }),
    transparent: true,
    depthWrite: false,
    blending: 'additive',
    label: 'wall light wash',
  }));

/** 번지는 빛 그림: 위 끝(띠 쪽)이 가장 밝고 아래로 사라진다 */
export function drawWash(): HTMLCanvasElement {
  const [W, H] = WALL_GLOW.canvas;
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    // 가까이는 가파르게, 멀리는 길게 (끝에서 0). 그림은 sRGB라 눈에 고른 값으로 적는다
    const k = (1 - t) ** 1.5;
    const v = Math.round(255 * k);
    g.fillStyle = `rgb(${v}, ${v}, ${v})`;
    g.fillRect(0, y, W, 1);
  }
  return canvas;
}

/** 빛 그림 판: x `from`~`to`, 위 끝이 y = 0에서 아래로 `reach` */
function washPlane(from: number, to: number, reach: number): Geometry {
  const plane = planeGeometry({ width: to - from, height: reach });
  plane.translate((from + to) / 2, -reach / 2, 0);
  // 판 끝 픽셀이 그림 밖을 읽어 반대쪽 끝(밝은 줄)이 한 줄로 비치지 않게 위아래를 조금 들인다
  const uv = plane.attribute('uv');
  for (let i = 0; i < uv.count; i++) uv.set(i, 1, 0.02 + 0.96 * uv.get(i, 1));
  uv.markChanged();
  return plane;
}

const lightMesh = (geometry: Geometry, material: Material, name: string): Mesh => {
  const mesh = new Mesh(geometry, material, name);
  mesh.castShadow = false;
  mesh.userData.pickable = false;
  return mesh;
};

/** 뒤 벽과 천장이 만나는 모서리의 조명 띠 (방 좌표: x 오른쪽, y 안쪽, z 위) */
export function cornerLightNodes(): Node {
  const { drop, height, depth, wall, ceiling } = WALL_GLOW.corner;
  const { left, right, back, ceiling: top } = ROOM;
  const bar = boxGeometry({ width: right - left, height: depth, depth: height });
  bar.translate((left + right) / 2, back - depth / 2, top - drop);
  // 벽: 판을 세워(위가 +z) 방 쪽을 보게 한다
  const onWall = washPlane(left, right, wall);
  onWall.rotateX(Math.PI / 2);
  onWall.translate(0, back - WALL_GLOW.gap, top - 0.01);
  // 천장: 판을 뒤집어 아래를 보게 한다 (벽 쪽 끝이 밝다)
  const onCeiling = washPlane(-right, -left, ceiling);
  onCeiling.rotateY(Math.PI);
  onCeiling.translate(0, back - 0.01, top - 0.02);
  const group = new Node('cornerLight');
  group.add(lightMesh(bar, strip(), 'corner light strip'), lightMesh(mergeGeometries([onWall, onCeiling]), wash(), 'corner light wash'));
  return group;
}

/** 선반 밑 조명 띠 (선반 좌표: 원점은 선반 판 밑면 가운데 벽면, x 오른쪽, y 위, z 방 쪽) */
export function shelfLightNode(length: number, boardDepth: number): Node {
  const { height, depth, wall } = WALL_GLOW.shelf;
  const bar = boxGeometry({ width: length - 0.3, height, depth });
  bar.translate(0, -height / 2, boardDepth - 0.3);
  const onWall = washPlane(-length / 2, length / 2, wall);
  onWall.translate(0, -0.02, 0.02);
  const group = new Node('shelfLight');
  group.add(lightMesh(bar, strip(), 'shelf light strip'), lightMesh(onWall, wash(), 'shelf light wash'));
  return group;
}
