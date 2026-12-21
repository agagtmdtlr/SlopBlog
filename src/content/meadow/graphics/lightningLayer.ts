import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere } from 'three';
import type { MeshBasicNodeMaterial } from 'three/webgpu';
import { MeadowFrame } from '../shaders/frame';
import { createBoltMaterial, createCloudGlowMaterial, createLightningUniforms } from '../shaders/lightning';
import type { CameraView, Environment } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import { LIGHTNING, type LightningStrike } from '../objects/lightning';
import { TUNED } from '../tuning';
import { boltArrays, CLOUD_CORNERS, toSrgb } from './look';

/**
 * 줄기 심과 번짐의 폭(boltWidth), 구름 속 번쩍임의 반지름(cloudGlowSize)과 세기(cloudGlow),
 * 번개 밝기를 화면 빛으로 바꾸는 몫(flashGain, 첫 번쩍임에서 1을 넘겨 심이 하얗게 타게 한다)은 튜닝(`tuning.ts`의 lightning)이다.
 */
const tuned = TUNED.lightning;

/** 번개 하나의 줄기·곁가지 마디를 심과 번짐 두 벌의 사각형으로 만든다 (`boltArrays`). */
function boltGeometry(strike: LightningStrike): BufferGeometry {
  const { start, end, corner, weight, glow } = boltArrays(strike);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(start, 3));
  geometry.setAttribute('aEnd', new BufferAttribute(end, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aWeight', new BufferAttribute(weight, 1));
  geometry.setAttribute('aGlow', new BufferAttribute(glow, 1));
  return geometry;
}

/**
 * 번개를 그린다: 땅까지 내리꽂히는 갈라진 줄기와, 번개가 친 구름 속의 번쩍임.
 * 번개가 바뀔 때만 줄기 지오메트리를 새로 만들고, 번쩍임은 프레임마다 밝기만 바꾼다. 번개가 없으면 그리지 않는다.
 * 장면을 비추는 번개 빛은 `MeadowWorld.environment`가 맡는다.
 */
export class LightningLayer implements RenderLayer {
  readonly object = new Group();
  private readonly bolt: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly cloudGlow: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly frame = new MeadowFrame();
  private readonly u = createLightningUniforms();
  private strike: LightningStrike | undefined;
  private shownStrike: LightningStrike | undefined;
  private flash = 0;

  constructor() {
    this.bolt = new Mesh(new BufferGeometry(), createBoltMaterial(this.frame, this.u));
    this.bolt.frustumCulled = false;

    const glowGeometry = new BufferGeometry();
    glowGeometry.setAttribute('position', new BufferAttribute(CLOUD_CORNERS, 2));
    // 2성분 `position`으로는 경계 구를 계산할 수 없으므로(NaN) 미리 둔다. 컬링은 끄므로 값은 쓰이지 않는다.
    glowGeometry.boundingSphere = new Sphere();
    this.cloudGlow = new Mesh(glowGeometry, createCloudGlowMaterial(this.frame, this.u));
    this.cloudGlow.frustumCulled = false;
    this.object.add(this.cloudGlow, this.bolt);
    this.object.visible = false;
  }

  /** 지금 번개와 그 밝기. 씬이 `frame`을 만들 때 넘긴다. */
  set(strike: LightningStrike | undefined, flash: number): void {
    this.strike = strike;
    this.flash = flash;
  }

  update({ camera, environment }: { camera: CameraView; environment: Environment }): void {
    const strike = this.strike;
    this.object.visible = !!strike && this.flash > 0.002;
    if (!strike || !this.object.visible) return;
    if (strike !== this.shownStrike) {
      this.shownStrike = strike;
      this.bolt.geometry.dispose();
      this.bolt.geometry = boltGeometry(strike);
      this.bolt.visible = strike.bolt.length > 0;
    }
    const u = this.u;
    this.frame.update(camera, environment);
    // 제곱근으로 줄기가 장면 빛보다 조금 더 오래 남아 눈에 걸린다.
    u.flash.value = Math.sqrt(this.flash) * tuned.flashGain;
    u.width.value.fromArray(tuned.boltWidth);
    u.color.value.fromArray(toSrgb(LIGHTNING.color));
    u.center.value.fromArray(strike.cloud);
    u.size.value = tuned.cloudGlowSize;
    u.glow.value = tuned.cloudGlow;
  }

  dispose(): void {
    for (const mesh of [this.bolt, this.cloudGlow]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
