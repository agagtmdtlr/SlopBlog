import { BufferAttribute, BufferGeometry, Group, Matrix4, type Material, Mesh, Vector2, Vector3, type Texture } from 'three';
import type { Geometry } from '../../../../lib/geometry';
import { branchSwayAt, leafShadowOf, LEAF_SHADOW_INTERVAL, outsideBranchGeometry as branchNodes, outsideSolidGeometry as solidNodes, swayBranch, type BranchGeometry as BranchShape } from '../look/outside';

export { OUTSIDE, branchSwayAt, leafShadowOf, sagLine, swayBranch } from '../look/outside';
import { HOME_TUNING, TUNED } from '../tuning';
import { homeNodeShaders, } from './pbr';
import { DUSK } from './duskRoom';
import { animateLeafShadow } from './windowLight';


/** three 없는 모양(`look/outside.ts`)을 three 지오메트리로 (속성 이름은 그대로, 셰이더 `shaders/outside.ts`가 읽는다) */
function threeGeometry(geometry: Geometry): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, attribute] of geometry.attributes) g.setAttribute(name, new BufferAttribute(attribute.array as Float32Array, attribute.itemSize));
  g.computeBoundingSphere();
  return g;
}

/** 지붕·건물·굴뚝·물탱크·안테나·전봇대·전깃줄 (three 지오메트리) */
export function outsideSolidGeometry(): BufferGeometry {
  return threeGeometry(solidNodes());
}

/** 나뭇가지와 잎 (three 지오메트리, 나머지는 `look/outside.ts`의 `BranchGeometry`와 같다) */
export type BranchGeometry = Omit<BranchShape, 'geometry'> & { readonly geometry: BufferGeometry };

export function outsideBranchGeometry(): BranchGeometry {
  const shape = branchNodes();
  return { ...shape, geometry: threeGeometry(shape.geometry) };
}

export interface OutsideView {
  readonly group: Group;
  /** 바람·창 불빛을 시각(초)에 맞춘다. 부르지 않으면 멈춰 있다 */
  update(seconds: number): void;
}

/**
 * 창밖 풍경을 만든다. `sky`는 뒤 하늘 판 (안개 색을 읽는다): 그림, 판 크기, 판의 월드 행렬을 거꾸로 한 것(그릴 때마다 맞춘다).
 */
export function createOutsideView(sky: { texture: Texture; mesh: Mesh; width: number; height: number; brightness: number }): OutsideView {
  const group = new Group();
  group.name = 'outside';
  const skyInverse = new Matrix4();
  const uniforms = {
    uTime: { value: 0 },
    uWireSway: HOME_TUNING.uniform('outside', 'wireSway'),
    uSunDirection: { value: DUSK.sunDirection },
    uSunColor: { value: DUSK.sunColor },
    uAmbient: { value: DUSK.skyColor },
    uSunLight: HOME_TUNING.uniform('outside', 'sunLight'),
    uShade: HOME_TUNING.uniform('outside', 'shade'),
    uLeafGlow: HOME_TUNING.uniform('outside', 'leafGlow'),
    uVeins: HOME_TUNING.uniform('outside', 'veins'),
    uBark: HOME_TUNING.uniform('outside', 'bark'),
    uWindowColor: HOME_TUNING.uniform('outside', 'windowColor'),
    uWindowLight: HOME_TUNING.uniform('outside', 'windowLight'),
    uLit: { value: TUNED.outside.windowsOn },
    uSky: { value: sky.texture },
    uSkyInverse: { value: skyInverse },
    uSkySize: { value: new Vector2(sky.width, sky.height) },
    uSkyBrightness: { value: sky.brightness },
    uHaze: HOME_TUNING.uniform('outside', 'haze'),
    uHazeStart: HOME_TUNING.uniform('outside', 'hazeStart'),
    uHazeDistance: HOME_TUNING.uniform('outside', 'hazeDistance'),
    uMetersPerUnit: { value: 0.09 },
  };
  // 나뭇가지는 같은 셰이더에 흔들림(`BRANCH_SWAY`)을 켠 재질로 그린다. 유니폼은 함께 쓴다
  const branchUniforms = Object.assign(uniforms, {
    uBranchWind: { value: 0 },
    uBranchSway: { value: new Vector3() },
  });
  const { createOutsideNodeMaterial } = homeNodeShaders().outside;
  const material: Material = createOutsideNodeMaterial(branchUniforms, false);
  const branchMaterial: Material = createOutsideNodeMaterial(branchUniforms, true);
  const solid = new Mesh(outsideSolidGeometry(), material);
  solid.name = 'outside-town';
  // 하늘 판의 행렬은 방이 놓인 뒤에야 정해진다: 그리기 직전에 맞춘다
  solid.onBeforeRender = () => {
    skyInverse.copy(sky.mesh.matrixWorld).invert();
  };
  const branch = outsideBranchGeometry();
  const tree = new Mesh(branch.geometry, branchMaterial);
  tree.name = 'outside-branch';
  tree.onBeforeRender = solid.onBeforeRender;
  // 흔들려도 잘리지 않게: 큰 가지 둘레를 넉넉히
  tree.frustumCulled = false;
  group.add(solid, tree);

  // 잎 그늘: 테두리 점만 CPU로 옮겨 그린다 (화면의 잎과 같은 식)
  const shadowPoints = new Float32Array(branch.rest);
  animateLeafShadow(leafShadowOf(branch, shadowPoints, TUNED.outside.leafShadow));
  let shadowAt = Number.NEGATIVE_INFINITY;
  return {
    group,
    update(seconds) {
      uniforms.uTime.value = seconds;
      // 켜진 창의 몫이 4분쯤에 한 번 천천히 늘었다 준다
      uniforms.uLit.value = TUNED.outside.windowsOn + 0.15 * Math.sin((2 * Math.PI * seconds) / 240);
      const sway = branchSwayAt(seconds, TUNED.outside.sway);
      branchUniforms.uBranchWind.value = sway.wind;
      branchUniforms.uBranchSway.value.set(sway.x, sway.y, sway.z);
      if (Math.abs(seconds - shadowAt) < LEAF_SHADOW_INTERVAL) return;
      shadowAt = seconds;
      swayBranch(branch, seconds, TUNED.outside.sway, shadowPoints, branch.leafOutline);
      animateLeafShadow(leafShadowOf(branch, shadowPoints, TUNED.outside.leafShadow));
    },
  };
}
