import { cylinderGeometry, roundedBoxGeometry, type Geometry } from '../../../../lib/geometry';
import { quatFromAxisAngle, quatRotateVec3, add, sub, type Vec3 } from '../../../../lib/math/math';
import type { RenderContext } from '../../../../lib/render';
import { InstanceSet, Material, Mesh, Scene } from '../../../../lib/scene';
import { installShading, TOON_MATERIAL } from '../../../../lib/shading/wgsl';
import { BLACK, KEY_BACK_Z, WHITE, keyboardWidth, type KeyInfo } from '../../keys';
import type { PianoState } from '../../piano';
import { TUNED } from '../../tuning';

/** 건반·몸체 툰 값 (공용 툰 재질 타입 `toon`) */
const KEY_TOON = { shadeEdges: [0.5, 0.05], shadeLevels: [1, 0.84, 0.66], rim: 0.25 } as const;
const BODY_TOON = { shadeEdges: [0.45, 0], shadeLevels: [1, 0.8, 0.6], rim: 0.15 } as const;

/** 몸체 치수 (흰 건반 폭 1 기준) */
const CASE = { margin: 0.75, height: 1.1, front: 0.45, top: -0.3 } as const;
const PANEL = { depth: 2.2, height: 1.5 } as const;

type Rgb = readonly [number, number, number];

/**
 * 전자 키보드를 순수 WebGPU 길의 scene 데이터로 둔다 (docs/content/keyboard.md):
 * 흰 건반·검은 건반 인스턴스 묶음 둘(둥근 상자), 몸체·뒤 판·작은 화면·손잡이 메시, 공용 툰 재질 타입 `toon`.
 * 프레임마다 건반이 내려간 정도로 뒤끝을 축 삼아 기울이고, 누른 건반은 빛 색 쪽으로 물들인다.
 */
export class KeyboardGpuScene {
  readonly scene = new Scene('keyboard');
  private readonly whites: InstanceSet;
  private readonly blacks: InstanceSet;
  private readonly materials: { readonly body: Material; readonly panel: Material; readonly screen: Material; readonly knob: Material };
  private readonly whiteKeys: readonly KeyInfo[];
  private readonly blackKeys: readonly KeyInfo[];

  constructor(render: RenderContext, keys: readonly KeyInfo[]) {
    installShading(render);
    this.whiteKeys = keys.filter((k) => !k.black);
    this.blackKeys = keys.filter((k) => k.black);
    const keyMaterial = new Material(TOON_MATERIAL.name, KEY_TOON, 'keyboard keys');
    this.whites = new InstanceSet(
      labeled(roundedBoxGeometry({ width: WHITE.width, height: WHITE.height, depth: WHITE.length, radius: 0.08, segments: 2 }), 'keyboard white key'),
      keyMaterial, ['instanceMatrix', 'instanceColor'], this.whiteKeys.length, 'white keys',
    );
    this.blacks = new InstanceSet(
      labeled(roundedBoxGeometry({ width: BLACK.width, height: BLACK.height, depth: BLACK.length, radius: 0.07, segments: 2 }), 'keyboard black key'),
      keyMaterial, ['instanceMatrix', 'instanceColor'], this.blackKeys.length, 'black keys',
    );

    const width = keyboardWidth(keys) + CASE.margin * 2;
    const front = WHITE.length / 2 + CASE.front;
    const back = KEY_BACK_Z - PANEL.depth;
    const body = new Material(TOON_MATERIAL.name, BODY_TOON, 'keyboard body');
    const panel = new Material(TOON_MATERIAL.name, BODY_TOON, 'keyboard panel');
    const screen = new Material(TOON_MATERIAL.name, { ...BODY_TOON, rim: 0 }, 'keyboard screen');
    const knob = new Material(TOON_MATERIAL.name, BODY_TOON, 'keyboard knob');
    this.materials = { body, panel, screen, knob };

    // 몸체: 건반 밑에 깔린 판. 윗면이 흰 건반 윗면보다 조금 낮다
    const caseShape = roundedBoxGeometry({ width, height: CASE.height, depth: front - back, radius: 0.25, segments: 3 })
      .translate(0, CASE.top - CASE.height / 2, (front + back) / 2);
    // 뒤 판: 건반 뒤에 솟은 조작부
    const panelShape = roundedBoxGeometry({ width, height: PANEL.height, depth: PANEL.depth, radius: 0.2, segments: 3 })
      .translate(0, CASE.top + PANEL.height / 2 - 0.2, KEY_BACK_Z - PANEL.depth / 2);
    const panelTop = CASE.top + PANEL.height - 0.2;
    const screenShape = roundedBoxGeometry({ width: 3.6, height: 0.08, depth: 1.1, radius: 0.03, segments: 1 })
      .translate(0, panelTop + 0.02, KEY_BACK_Z - PANEL.depth / 2);
    const knobs = [-width / 2 + 1.4, -width / 2 + 2.8, width / 2 - 2.8, width / 2 - 1.4].map((x, i) =>
      labeled(
        cylinderGeometry({ radiusTop: 0.38, radiusBottom: 0.42, height: 0.36, radialSegments: 24 }).translate(x, panelTop + 0.16, KEY_BACK_Z - PANEL.depth / 2),
        `keyboard knob ${i}`,
      ),
    );
    this.scene.add(
      new Mesh(labeled(caseShape, 'keyboard case'), body, 'case'),
      new Mesh(labeled(panelShape, 'keyboard panel'), panel, 'panel'),
      new Mesh(labeled(screenShape, 'keyboard screen'), screen, 'screen'),
      ...knobs.map((shape, i) => new Mesh(shape, knob, `knob ${i}`)),
      this.whites,
      this.blacks,
    );
    render.addScene(this.scene);
  }

  /** 이번 프레임의 건반 자세와 색을 쓴다 */
  sync(piano: PianoState): void {
    const look = TUNED.look;
    this.materials.body.set('color', look.body);
    this.materials.panel.set('color', look.panel);
    this.materials.screen.set('color', look.screen);
    this.materials.knob.set('color', look.knob);
    const angle = (look.pressAngle * Math.PI) / 180;
    const place = (set: InstanceSet, keys: readonly KeyInfo[], base: Rgb) => {
      set.setCount(keys.length);
      keys.forEach((key, i) => {
        const depth = piano.depth[key.index];
        // 뒤끝 아랫선을 축으로 앞이 내려가게 기울인다
        const rotation = quatFromAxisAngle([1, 0, 0], angle * depth);
        const pivot: Vec3 = [key.center[0], key.center[1] - key.size[1] / 2, KEY_BACK_Z];
        const position = add(pivot, quatRotateVec3(rotation, sub(key.center, pivot)));
        set.setMatrix(i, position, rotation, 1).setColor(i, mix(base, look.pressed, depth * look.pressedMix));
      });
    };
    place(this.whites, this.whiteKeys, look.white as Rgb);
    place(this.blacks, this.blackKeys, look.black as Rgb);
  }
}

function labeled(geometry: Geometry, label: string): Geometry {
  geometry.label = label;
  return geometry;
}

function mix(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
