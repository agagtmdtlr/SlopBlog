import { Color, Group, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { SceneLights } from '../../../lib/shading';
import { createPbrNodeMaterial } from '../../../lib/shading/node';
import type { FrameView } from '../../../runtime/frame';
import type { RenderLayer } from '../../../runtime/render/graphics';
import type { SceneTuning } from '..';

/** sRGB 색 (튜닝 값) → 선형 RGB */
export function srgbToLinear([r, g, b]: readonly number[]): [number, number, number] {
  const c = new Color().setRGB(r, g, b, 'srgb');
  return [c.r, c.g, c.b];
}

/**
 * 씬의 바닥과 빛 (docs/content/scenes.md). 재질은 공용 PBR이고 빛은 장면 광원 묶음(`SceneLights`) 하나로 받는다.
 * 묶음 안의 `Vector3`를 프레임마다 실행기가 낸 빛으로 고쳐 넣으므로 편집기에서 빛을 바꾸면 바로 따른다.
 */
export class SceneLayer implements RenderLayer {
  readonly object = new Group();
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly sunColor = new Vector3(1, 1, 1);
  private readonly sky = new Vector3();
  private readonly groundLight = new Vector3();
  readonly lights: SceneLights = {
    sun: { direction: this.sunDirection, color: this.sunColor },
    ambient: { sky: this.sky, ground: this.groundLight },
  };
  private readonly groundColor = new Vector3();
  private readonly groundRoughness = { value: 0.9 };
  private readonly plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly groundMaterial = createPbrNodeMaterial({ lights: this.lights, baseColor: this.groundColor, roughness: this.groundRoughness });
  private readonly ground = new Mesh(this.plane, this.groundMaterial);

  constructor(private readonly tuning: SceneTuning) {
    this.ground.name = 'scene-ground';
    this.object.add(this.ground);
  }

  update({ environment }: FrameView): void {
    this.sunDirection.fromArray(environment.lightDirection);
    this.sunColor.fromArray(environment.lightColor);
    this.sky.fromArray(environment.skyColor);
    this.groundLight.fromArray(environment.groundColor);
    const ground = this.tuning.values.ground;
    this.ground.visible = ground.visible;
    this.ground.scale.set(ground.size, 1, ground.size);
    this.groundColor.fromArray(srgbToLinear(ground.color));
    this.groundRoughness.value = ground.roughness;
  }

  dispose(): void {
    this.plane.dispose();
    this.groundMaterial.dispose();
  }
}
