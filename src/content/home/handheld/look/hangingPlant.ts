import { CatmullRomCurve3, Geometry, cylinderGeometry, latheGeometry, mergeGeometries, torusGeometry, tubeGeometry } from '../../../../lib/geometry';
import { Vector3 } from '../../../../lib/math';
import { createRandom } from '../../../../lib/math/random';
import { Mesh, Node, type Material } from '../../../../lib/scene';
import { paletteAtlas, paletteSceneMaterial } from './paletteAtlas';

/**
 * 벽 선반 왼쪽 끝에 건 늘어지는 덩굴 화분 (2026-12-25 사용자 요청: 밋밋한 모니터 뒤 벽을 보내 준 이미지처럼).
 * 벽에 단 쇠 고리에 테라코타 화분을 끼웠고, 하트 모양 잎의 스킨답서스가 화분 위로 무성하게 나와 앞과 옆으로 늘어진다. 리소스 없음, 상표·글자 없음.
 * 화분 그림(`plant.ts`)과 같은 꾀로 팔레트 그림 한 장을 써 메시 하나다 (그리기 하나, 그림자 하나).
 *
 * 같은 잎과 화분을 크기·줄기만 바꿔 창 벽 선반의 두 화분(`windowWall.ts`)도 짓는다 (`PlantShape`).
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 화분 바닥 높이의 벽면, x 오른쪽, y 위, z 벽에서 방 쪽. 뒤 벽 자리(`wall`)에 놓는다.
 */
/** 화분 하나의 모양 (치수의 뜻은 `HANGING_PLANT`) */
export interface PlantShape {
  readonly pot: { readonly bottom: number; readonly top: number; readonly height: number; readonly rim: number; readonly out: number };
  readonly crown: number;
  readonly vines: readonly (readonly [angle: number, drop: number])[];
  readonly spacing: number;
  readonly leaf: readonly [number, number];
  readonly seed: number;
  /** 잎 빛깔: 기본은 밝은 초록, `dusky`는 어두운 창 벽에 맞춘 차분한 초록 */
  readonly tones?: 'dusky';
  /** 선반 위 화분: 벽에서 선반 앞 끝까지. 화분 바닥 아래로 늘어진 줄기와 잎은 이보다 앞에 온다. 없으면 벽 고리에 끼운 화분이다 */
  readonly ledge?: number;
}

/** 벽 고리에 끼운 큰 화분 */
export const HANGING_PLANT = {
  /** 화분: 아래·위 바깥 반지름, 높이, 테두리 높이, 벽에서 화분 축까지 */
  pot: { bottom: 0.5, top: 0.72, height: 1.0, rim: 0.2, out: 0.95 },
  /** 위로 무성한 잎 수 */
  crown: 40,
  /** 늘어진 줄기: 방위각(0 = 오른쪽, π/2 = 방 쪽)과 화분 테두리에서 늘어진 길이 */
  vines: [
    [0.15, 1.9],
    [0.7, 2.9],
    [1.15, 1.7],
    [1.6, 4.2],
    [2.0, 2.5],
    [2.45, 3.5],
    [2.95, 1.8],
  ] as const,
  /** 줄기에서 잎 사이 거리, 잎 길이 (위 → 끝) */
  spacing: 0.27,
  leaf: [0.44, 0.24] as const,
  seed: 2626,
  /** 방 빛 배율: 붉은 방 빛에서 초록이 검게 묻히지 않게 */
  roomBoost: 2.8,
} as const;

const ATLAS = paletteAtlas(
  {
    terracotta: { color: 0xc47a50, roughness: 0.85, metal: 0 },
    terracottaPale: { color: 0xdca57e, roughness: 0.9, metal: 0 },
    soil: { color: 0x3a2a20, roughness: 0.95, metal: 0 },
    leaf: { color: 0x7cb562, roughness: 0.42, metal: 0 },
    leafDark: { color: 0x5a9148, roughness: 0.42, metal: 0 },
    leafPale: { color: 0xb9d27c, roughness: 0.45, metal: 0 },
    stem: { color: 0x94b266, roughness: 0.6, metal: 0 },
    iron: { color: 0x2b2724, roughness: 0.5, metal: 0.4 },
    dusky: { color: 0x90b070, roughness: 0.5, metal: 0 },
    duskyDark: { color: 0x74945e, roughness: 0.5, metal: 0 },
    duskyPale: { color: 0xb4c78a, roughness: 0.52, metal: 0 },
  },
  4,
);
type Tone = Parameters<typeof ATLAS.uv>[0];

/**
 * 하트 모양 잎 하나 (앞뒤 두 면). `base`에서 나와 `along`으로 뻗고 `face` 쪽을 본다. 가운데 맥을 따라 살짝 접혔다.
 */
function leaf(base: Vector3, along: Vector3, face: Vector3, length: number, tone: Tone): Geometry {
  const y = along.clone().normalize();
  const x = new Vector3().crossVectors(y, face).normalize();
  const z = new Vector3().crossVectors(x, y);
  // 반쪽 윤곽 (폭, 길이 몫): 꼭지 옆이 불룩하고 끝이 뾰족하다
  const half: readonly (readonly [number, number])[] = [
    [0, 0.06],
    [0.24, -0.04],
    [0.43, 0.18],
    [0.36, 0.52],
    [0.15, 0.84],
    [0, 1],
  ];
  const positions: number[] = [];
  const put = (u: number, v: number) => {
    const fold = Math.abs(u) * 0.35 - v * v * 0.18;
    const at = (axis: 'x' | 'y' | 'z') => base[axis] + (x[axis] * u + y[axis] * v + z[axis] * fold) * length;
    // 벽에 닿은 잎은 벽면을 따라 눌린다
    positions.push(at('x'), at('y'), Math.max(at('z'), 0.02));
  };
  for (const side of [1, -1])
    for (let i = 1; i < half.length - 1; i++) {
      const corners: (readonly [number, number])[] = [half[0], half[i], half[i + 1]];
      for (const order of side > 0 ? [corners, [...corners].reverse()] : [[...corners].reverse(), corners]) for (const [u, v] of order) put(u * side, v);
    }
  const geometry = new Geometry();
  geometry.setAttribute('position', new Float32Array(positions), 3);
  geometry.setAttribute('uv', new Float32Array((positions.length / 3) * 2), 2);
  geometry.computeVertexNormals();
  return ATLAS.paint(geometry, tone);
}

/** 화분·고리·덩굴을 한 지오메트리로 */
export function hangingPlantGeometry({ pot, crown, vines, spacing, leaf: size, seed, ledge, tones }: PlantShape = HANGING_PLANT): Geometry {
  const rand = createRandom(seed);
  const parts: Geometry[] = [];
  const at = (g: Geometry, tone: Tone) => {
    g.translate(0, 0, pot.out);
    parts.push(ATLAS.paintFlat(g, tone));
  };
  // 화분 몸통, 밝은 테두리, 흙
  at(latheGeometry({ points: [[0, 0], [pot.bottom, 0], [pot.top - 0.04, pot.height - pot.rim]], segments: 22 }), 'terracotta');
  const y1 = pot.height - pot.rim;
  at(latheGeometry({ points: [[pot.top - 0.06, y1], [pot.top + 0.05, y1], [pot.top + 0.07, pot.height], [pot.top - 0.04, pot.height], [pot.top - 0.07, pot.height - 0.12]], segments: 22 }), 'terracottaPale');
  at(latheGeometry({ points: [[pot.top - 0.06, pot.height - 0.12], [0, pot.height - 0.08]], segments: 22 }), 'soil');
  if (ledge === undefined) {
    // 테두리 밑을 받치는 쇠 고리와 벽까지 가는 팔, 벽 받침
    const ring = torusGeometry({ radius: pot.top - 0.01, tube: 0.035, radialSegments: 6, tubularSegments: 26 });
    ring.rotateX(Math.PI / 2);
    ring.translate(0, y1 - 0.04, 0);
    at(ring, 'iron');
    const arm = cylinderGeometry({ radiusTop: 0.04, radiusBottom: 0.04, height: pot.out - pot.top + 0.02, radialSegments: 8 });
    arm.rotateX(Math.PI / 2);
    arm.translate(0, y1 - 0.04, (pot.out - pot.top + 0.02) / 2);
    parts.push(ATLAS.paintFlat(arm, 'iron'));
    const plate = cylinderGeometry({ radiusTop: 0.17, radiusBottom: 0.17, height: 0.05, radialSegments: 14 });
    plate.rotateX(Math.PI / 2);
    plate.translate(0, y1 - 0.04, 0.025);
    parts.push(ATLAS.paintFlat(plate, 'iron'));
  }

  const greens: readonly Tone[] = tones ? ['dusky', 'dusky', 'duskyDark', 'duskyPale'] : ['leaf', 'leaf', 'leafDark', 'leafPale'];
  const tone = (): Tone => greens[Math.floor(rand() * 4)];
  // 벽 속으로 들어가지 않게, 선반 화분이면 선반 판도 뚫지 않게 z를 잡는다
  const clear = (v: Vector3) => {
    v.z = Math.max(v.z, ledge !== undefined && v.y < 0.06 ? ledge + 0.05 : 0.1);
    return v;
  };
  // 위로 무성한 잎: 흙 위에서 사방으로, 바깥일수록 눕는다
  for (let i = 0; i < crown; i++) {
    const t = Math.sqrt((i + 0.5) / crown);
    const a = i * 2.39996;
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a));
    const base = clear(new Vector3(dir.x * t * pot.top * 1.05, pot.height + 0.08 + (1 - t) * 0.62 + rand() * 0.14, pot.out + dir.z * t * pot.top * 1.05));
    const along = new Vector3(dir.x * (0.5 + t), 0.75 - t * 1.15, dir.z * (0.5 + t));
    parts.push(leaf(base, along, new Vector3(dir.x * 0.5, 0.9, dir.z * 0.5 + 0.35), size[0] * (0.95 + rand() * 0.3), tone()));
  }
  // 늘어진 줄기와 어긋나게 붙은 잎
  for (const [a, drop] of vines) {
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const sway = (rand() - 0.5) * 0.5;
    const points = [
      new Vector3(cx * pot.top * 0.6, pot.height - 0.05, pot.out + cz * pot.top * 0.6),
      new Vector3(cx * (pot.top + 0.12), pot.height + 0.12, pot.out + cz * (pot.top + 0.12)),
      new Vector3(cx * (pot.top + 0.3), pot.height - drop * 0.22, pot.out + cz * (pot.top + 0.2)),
      new Vector3(cx * (pot.top + 0.26) + sway * 0.5, pot.height - drop * 0.6, pot.out + cz * pot.top * 0.95),
      new Vector3(cx * (pot.top + 0.18) + sway, pot.height - drop, pot.out + cz * pot.top * 0.8),
    ].map(clear);
    const curve = new CatmullRomCurve3(points);
    parts.push(ATLAS.paintFlat(tubeGeometry(curve, { tubularSegments: 14, radius: 0.022, radialSegments: 4 }), 'stem'));
    const count = Math.round(drop / spacing);
    const samples = curve.getPoints(count);
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const side = i % 2 ? 1 : -1;
      const out = new Vector3(cx, 0, cz);
      const across = new Vector3(-cz * side, 0, cx * side);
      const along = new Vector3(across.x * 0.8 + out.x * 0.35, -0.75 - rand() * 0.4, across.z * 0.8 + out.z * 0.35);
      parts.push(leaf(clear(samples[i].clone()), along, new Vector3(out.x * 0.7, 0.3, out.z * 0.7 + 0.5), size[0] + (size[1] - size[0]) * t + rand() * 0.06, tone()));
    }
  }
  return mergeGeometries(parts);
}

/** 화분들이 함께 쓰는 재질 (정적 묶음 하나로 그려진다) */
let shared: Material | null = null;
export const plantMaterial = (): Material => (shared ??= paletteSceneMaterial(ATLAS.maps(), 'ceramic', HANGING_PLANT.roomBoost));

/** 늘어지는 덩굴 화분 (scene 노드) */
export function hangingPlantNode(): Node {
  const mesh = new Mesh(hangingPlantGeometry(), plantMaterial(), 'hangingPlant');
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new Node('hangingPlant');
  group.add(mesh);
  return group;
}
