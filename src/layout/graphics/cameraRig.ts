import { boxGeometry, cylinderGeometry, Geometry, octahedronGeometry } from '../../lib/geometry';
import { Matrix4 } from '../../lib/math';
import { Material, Mesh, Node } from '../../lib/scene';
import { TOON_MATERIAL } from '../../lib/shading/wgsl';
import type { Bounds, Vec3 } from '../../lib/editable';

/** 몸체 색 (sRGB 0~1) */
const BODY: Vec3 = [0x3b / 255, 0x42 / 255, 0x52 / 255];
const LENS: Vec3 = [0x23 / 255, 0x26 / 255, 0x2e / 255];
const MARKER: Vec3 = [0xd0 / 255, 0x45 / 255, 0x3a / 255];
const LINE: Vec3 = [0x2b / 255, 0x2f / 255, 0x3a / 255];
/** 절두체 틀의 비율: 메인 페이지는 늘 4:3 틀에 그린다 */
const ASPECT = 4 / 3;

/** 몸체 상자 (몸체 좌표, 카메라처럼 -Z를 본다) */
const BODY_BOX = { min: [-0.5, -0.36, -0.75] as Vec3, max: [0.5, 0.5, 0.35] as Vec3 };
const MARKER_RADIUS = 0.2;
/** 절두체 선분 수: 눈 → 네 모서리 4, 먼 틀 4, 위쪽 세모 3 */
const SEGMENTS = 11;

/** 추상화 보기 장면의 카메라 개체 (docs/tools/abstractView.md "카메라 개체"). 추상화 보기 작업 화면에만 그린다 */
export interface CameraRig {
  /** 장면에 넣을 뿌리 (월드 좌표) */
  readonly root: Node;
  /** 몸체 (고르기 대상) */
  readonly body: Node;
  /** 겨누는 곳 표시 (고르기 대상) */
  readonly marker: Mesh;
  /** 콘텐츠 카메라 값으로 자리·방향·절두체를 맞춘다 */
  update(frame: { position: Vec3; target: Vec3; up: Vec3; fovY: number }): void;
  /** 몸체·겨누는 곳의 경계 상자 (편집기 표시·F) */
  bodyBounds(): Bounds;
  markerBounds(): Bounds;
}

const toon = (color: Vec3, label: string) => new Material(TOON_MATERIAL.name, { color }, label);

/**
 * 카메라 개체: 카메라 몸체(상자 + 렌즈 + 위쪽 뷰파인더)와 4:3 시야 절두체 선(겨누는 곳까지, 위쪽에 작은 세모), 겨누는 곳의 빨간 팔면체.
 * 몸체는 카메라처럼 제 좌표 -Z를 보고 +Y(화면 위)를 콘텐츠의 위쪽 기준에 맞춘다. scene 노드라 gpu 길 render 층이 그린다 (포팅 단계 7).
 */
export function createCameraRig(): CameraRig {
  const root = new Node('layout-camera-rig');
  const body = new Node('layout-camera-body');
  const bodyMaterial = toon(BODY, 'camera rig body');

  const box = new Mesh(boxGeometry({ width: 1, height: 0.72, depth: 0.7 }), bodyMaterial, 'camera-rig-box');
  const lens = new Mesh(cylinderGeometry({ radiusTop: 0.24, radiusBottom: 0.28, height: 0.4, radialSegments: 20 }), toon(LENS, 'camera rig lens'), 'camera-rig-lens');
  lens.setRotation(Math.PI / 2, 0, 0).setPosition(0, 0, -0.55);
  const finder = new Mesh(boxGeometry({ width: 0.36, height: 0.14, depth: 0.3 }), bodyMaterial, 'camera-rig-finder');
  finder.setPosition(-0.18, 0.43, 0.05);
  body.add(box, lens, finder);

  const positions = new Float32Array(SEGMENTS * 2 * 3);
  const frustumGeometry = new Geometry('camera rig frustum');
  frustumGeometry.topology = 'line-list';
  frustumGeometry.setAttribute('position', positions, 3);
  const frustum = new Mesh(frustumGeometry, new Material('unlit', { color: LINE }, 'camera rig lines'), 'camera-rig-frustum');
  frustum.frustumCulled = false;
  body.add(frustum);

  const marker = new Mesh(octahedronGeometry({ radius: MARKER_RADIUS }), toon(MARKER, 'camera rig marker'), 'camera-rig-marker');
  root.add(body, marker);

  const look = new Matrix4();

  const writeFrustum = (distance: number, fovY: number) => {
    const h = distance * Math.tan(((fovY / 2) * Math.PI) / 180);
    const w = h * ASPECT;
    const z = -distance;
    const corners = [
      [-w, -h, z],
      [w, -h, z],
      [w, h, z],
      [-w, h, z],
    ];
    const segments: number[][] = [];
    for (const c of corners) segments.push([0, 0, 0], c);
    for (let i = 0; i < 4; i++) segments.push(corners[i], corners[(i + 1) % 4]);
    const apex = [0, h + w * 0.25, z];
    segments.push([-w * 0.25, h, z], apex, apex, [w * 0.25, h, z], [-w * 0.25, h, z], [w * 0.25, h, z]);
    segments.flat().forEach((v, i) => (positions[i] = v));
    frustumGeometry.markChanged();
  };

  return {
    root,
    body,
    marker,
    update(frame) {
      // Matrix4.lookAt은 카메라처럼 -Z가 겨누는 쪽인 회전을 만든다 (three와 같다)
      look.lookAt(frame.position, frame.target, frame.up).setPosition(frame.position[0], frame.position[1], frame.position[2]);
      body.setLocalMatrix(look.elements);
      const [ex, ey, ez] = frame.position;
      const [tx, ty, tz] = frame.target;
      writeFrustum(Math.hypot(tx - ex, ty - ey, tz - ez), frame.fovY);
      marker.setPosition(tx, ty, tz);
      root.updateWorld();
    },
    bodyBounds() {
      return { min: BODY_BOX.min, max: BODY_BOX.max, matrix: Array.from(body.worldMatrix.elements) };
    },
    markerBounds() {
      const r = MARKER_RADIUS;
      return { min: [-r, -r, -r], max: [r, r, r], matrix: Array.from(marker.worldMatrix.elements) };
    },
  };
}
