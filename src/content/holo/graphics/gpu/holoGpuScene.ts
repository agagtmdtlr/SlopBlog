import { Geometry, planeGeometry } from '../../../../lib/geometry';
import { ShadowFeature, type RenderContext } from '../../../../lib/render';
import { Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading } from '../../../../lib/shading/wgsl';
import type { CrumpleCloth } from '../../objects/cloth';
import { applyHoloLook, CLOTH_MATERIAL, FLOOR_MATERIAL, HOLO_TYPES } from './holoTypes';

/** 바닥 판 한 변 (카메라에서 멀어지면 배경으로 녹아들어 가장자리가 보이지 않는다) */
const FLOOR_SIZE = 40;

/**
 * 홀로그래피 천 장면 (docs/content/holo.md "그리기 길"): 천 메시 하나(시뮬레이션 자리 배열을 그대로 정점 자리로 쓴다)와 바닥 판 하나, 해 그림자.
 * 천은 그림자를 드리우고 받는다(접힌 겹 아래가 어둡다). 바닥은 받기만 한다. 법선은 프레임마다 격자 이웃 차분으로 다시 잰다.
 */
export class HoloGpuScene {
  readonly scene = new Scene('holo');
  private readonly geometry: Geometry;
  private readonly normals: Float32Array;
  private readonly clothMesh: Mesh;
  private readonly floorMesh: Mesh;
  private readonly cloth: CrumpleCloth;

  constructor(render: RenderContext, cloth: CrumpleCloth) {
    installShading(render);
    for (const type of HOLO_TYPES) render.materials.register(type);
    this.cloth = cloth;
    const n = cloth.count;
    this.normals = new Float32Array(cloth.points * 3);
    const uv = new Float32Array(cloth.points * 2);
    const index: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        uv[(j * n + i) * 2] = i / (n - 1);
        uv[(j * n + i) * 2 + 1] = j / (n - 1);
        if (i < n - 1 && j < n - 1) {
          // 칸마다 대각을 엇갈려 접힌 줄이 톱니처럼 보이지 않게 한다 (광선 훑기 `CrumpleCloth.raycast`와 같은 짝)
          const a = j * n + i;
          if ((i + j) % 2 === 0) index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
          else index.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
        }
      }
    }
    // 시뮬레이션 배열을 그대로 감싼다 (`sync`가 `markChanged`로 알린다)
    this.geometry = new Geometry();
    this.geometry.label = 'holo cloth';
    this.geometry.setAttribute('position', cloth.pos, 3);
    this.geometry.setAttribute('normal', this.normals, 3);
    this.geometry.setAttribute('uv', uv, 2);
    this.geometry.setIndex(index);
    this.writeNormals();

    this.clothMesh = new Mesh(this.geometry, new Material(CLOTH_MATERIAL.name, {}, 'holo cloth'), 'cloth');
    this.clothMesh.castShadow = this.clothMesh.receiveShadow = true;
    const floorShape = planeGeometry({ width: FLOOR_SIZE, height: FLOOR_SIZE }).rotateX(-Math.PI / 2);
    floorShape.label = 'holo floor';
    this.floorMesh = new Mesh(floorShape, new Material(FLOOR_MATERIAL.name, {}, 'holo floor'), 'floor');
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh, this.clothMesh);
    // 그림자는 카메라가 보는 천 둘레만 덮는다. 앞뒤 면을 모두 깊이에 그려 얇은 천이 빛을 새지 않게 한다
    render.enable(new ShadowFeature({ area: { center: [0, 0, -0.1], radius: 1.8 }, cull: 'none' }));
    render.addScene(this.scene);
  }

  /** 이번 프레임의 천 모양과 재질 값을 쓴다 */
  sync(time: number): void {
    this.writeNormals();
    this.geometry.markChanged();
    applyHoloLook(this.clothMesh.material, this.floorMesh.material, time);
  }

  /** 법선: 격자 이웃 차분 (+X 차분 × +Z 차분의 반대, 펴진 천에서 위를 본다) */
  private writeNormals(): void {
    const { pos, count: n } = this.cloth;
    const normals = this.normals;
    for (let j = 0; j < n; j++) {
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, n - 1);
      for (let i = 0; i < n; i++) {
        const r = (j * n + Math.min(i + 1, n - 1)) * 3;
        const l = (j * n + Math.max(i - 1, 0)) * 3;
        const u = (j1 * n + i) * 3;
        const d = (j0 * n + i) * 3;
        const sx = pos[r] - pos[l];
        const sy = pos[r + 1] - pos[l + 1];
        const sz = pos[r + 2] - pos[l + 2];
        const tx = pos[u] - pos[d];
        const ty = pos[u + 1] - pos[d + 1];
        const tz = pos[u + 2] - pos[d + 2];
        // t × s: 펴진 천(s = +X, t = +Z)에서 +Y
        let nx = ty * sz - tz * sy;
        let ny = tz * sx - tx * sz;
        let nz = tx * sy - ty * sx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const k = (j * n + i) * 3;
        normals[k] = nx;
        normals[k + 1] = ny;
        normals[k + 2] = nz;
      }
    }
  }
}
