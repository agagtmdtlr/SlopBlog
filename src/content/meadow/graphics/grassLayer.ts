import { BufferAttribute, Group, InstancedBufferGeometry, Mesh } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { MeadowFrame } from '../shaders/frame';
import { createGrassMaterial, createGrassUniforms, type GrassUniforms } from '../shaders/grass';
import { MeadowTerrain } from '../shaders/terrain';
import type { Vec3 } from '../../../lib/math/math';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { WindFrame } from '../objects/wind';
import { bladeArrays, cameraForward, GRASS_BLADE, GRASS_RINGS, grassFadeColor, grassGridCenter } from './look';

export { GRASS_BLADE, GRASS_RINGS } from './look';

/** 밑동에서 끝으로 가며 가늘어지는 잎 하나 (`bladeArrays`) */
function bladeGeometry(): InstancedBufferGeometry {
  const { positions, indices } = bladeArrays();
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  return geometry;
}

/**
 * 초원 잔디를 그린다. 잔디는 버퍼에 담지 않고, 정점 셰이더가 격자 칸의 월드 좌표에서 해시로 잎을 만든다.
 * 그래서 초원이 아무리 넓어도 카메라 둘레 격자 셋만큼(약 21만 8천 칸)만 그린다. 바람은 정점 셰이더가 휜다.
 */
export class GrassLayer implements RenderLayer {
  readonly object = new Group();
  private readonly meshes: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>[];
  private readonly rings: { frame: MeadowFrame; terrain: MeadowTerrain; u: GrassUniforms }[];
  private wind: WindFrame | undefined;
  private pusher: { center: Vec3; radius: number } | undefined;
  private swellTime = 0;

  /** @param groundColor 잔디 아래 땅의 색 (선형 RGB). 먼 잎이 이 색을 받은 땅으로 녹아든다. */
  constructor(private readonly groundColor: Vec3) {
    this.rings = [];
    this.meshes = GRASS_RINGS.map((ring) => {
      const geometry = bladeGeometry();
      geometry.instanceCount = ring.size * ring.size;
      const state = { frame: new MeadowFrame(), terrain: new MeadowTerrain(), u: createGrassUniforms() };
      this.rings.push(state);
      const material = createGrassMaterial(ring, state.frame, state.terrain, state.u);
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    });
  }

  /** 이번 프레임의 바람, 잔디를 밀어내는 몸, 땅 너울의 시각. 씬이 `frame`을 만들 때 넘긴다. */
  set(wind: WindFrame, pusher: { center: Vec3; radius: number }, swellTime: number): void {
    this.wind = wind;
    this.pusher = pusher;
    this.swellTime = swellTime;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const forward = cameraForward(camera.position, camera.target);
    const fade = grassFadeColor(this.groundColor, environment);

    GRASS_RINGS.forEach((ring, index) => {
      const { frame, terrain, u } = this.rings[index];
      frame.update(camera, environment);
      terrain.update(this.swellTime);
      u.cameraForward.value.set(forward[0], forward[1]);
      // 칸에 맞춰 옮겨야 잎이 카메라를 따라 미끄러지지 않는다.
      u.gridCenter.value.set(...grassGridCenter(ring, camera.position, forward));
      u.fadeColor.value.fromArray(fade);
      // 튜닝 값 (편집기에서 바꾸면 다음 프레임에 보인다)
      const blade = GRASS_BLADE;
      u.height.value.set(blade.height[0], blade.height[1], blade.tallHeight[0], blade.tallHeight[1]);
      u.tallChance.value = blade.tallChance;
      u.width.value.fromArray(blade.width);
      u.pushReach.value = blade.pushReach;
      u.saturation.value = blade.saturation;
      u.rootColor.value.fromArray(blade.rootColor);
      u.tipColor.value.fromArray(blade.tipColor);
      u.colorFade.value.fromArray(blade.colorFade);
      const wind = this.wind;
      if (wind) {
        u.time.value = wind.time;
        u.windDir.value.set(wind.direction[0], wind.direction[1]);
        u.windStrength.value = wind.strength;
        u.gustTravel.value = wind.gustTravel;
      }
      const p = this.pusher;
      if (p) u.pusher.value.set(p.center[0], p.center[1], p.center[2], p.radius);
    });
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
