/**
 * 지오메트리 (docs/lib/geometry.md): 꼭짓점 속성·색인·재질 칸을 가진 순수 데이터 `Geometry`, three.js와 같은 꼴을 내는 빌더,
 * 곡선·모양, 합치기, 광선 닿기, 이름으로 만드는 종류 등록부. 포팅 계획(docs/plans/webgpuPort.md)의 단계 2, scene 층이다.
 * three.js와 GPU를 가져오지 않는다 (three 짝 맞추기는 `graphics/three.ts`).
 */
export { GeometryAttribute, attributeFormat, attributeBytes, type AttributeArray, type AttributeFormat, type AttributeName, type GeometrySemantic } from './attribute';
export { Geometry, makeIndex, type GeometryGroup, type IndexArray, type Topology, type VertexStream } from './geometry';
export { GeometryWriter } from './writer';
export { MorphTargets, type MorphTarget } from './morph';
export {
  boxGeometry,
  planeGeometry,
  circleGeometry,
  ringGeometry,
  sphereGeometry,
  cylinderGeometry,
  coneGeometry,
  torusGeometry,
  torusKnotGeometry,
  capsuleGeometry,
  latheGeometry,
  type BoxOptions,
  type PlaneOptions,
  type CircleOptions,
  type RingOptions,
  type SphereOptions,
  type CylinderOptions,
  type ConeOptions,
  type TorusOptions,
  type TorusKnotOptions,
  type CapsuleOptions,
  type LatheOptions,
} from './builders/primitives';
export { polyhedronGeometry, tetrahedronGeometry, octahedronGeometry, icosahedronGeometry, dodecahedronGeometry, type PolyhedronOptions } from './builders/polyhedron';
export { roundedBoxGeometry, type RoundedBoxOptions } from './builders/roundedBox';
export { tubeGeometry, type TubeOptions } from './builders/tube';
export { edgesGeometry } from './builders/edges';
export { wireframeIndex } from './wireframe';
export { shapeGeometry, extrudeGeometry, type ExtrudeOptions } from './builders/shape';
export { Curve, Curve2, Curve3, type CurveVector, type FrenetFrames } from './curves/curve';
export {
  LineCurve,
  QuadraticBezierCurve,
  CubicBezierCurve,
  EllipseCurve,
  SplineCurve,
  LineCurve3,
  QuadraticBezierCurve3,
  CubicBezierCurve3,
  CatmullRomCurve3,
  type CatmullRomType,
} from './curves/curves';
export { CurvePath, Path, Shape } from './curves/path';
export { contourArea, isClockWise, triangulateShape } from './curves/shapeUtils';
export { mergeGeometries, mergeVertices } from './merge';
export { attributeAt, intersectGeometry, type GeometryHit } from './raycast';
export {
  registerGeometryKind,
  geometryKind,
  geometryKinds,
  buildGeometry,
  geometryKey,
  resolveOptions,
  GeometryCache,
  type GeometryKind,
  type GeometryDesc,
  type GeometryParam,
  type GeometryOptions,
  type GeometryValue,
} from './registry';
