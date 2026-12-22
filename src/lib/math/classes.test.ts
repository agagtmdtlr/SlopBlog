import { describe, expect, it } from 'vitest';
import REFERENCE from './classes.reference.json';
import { Box3, Color, Containment, linearHex, Euler, Frustum, Matrix4, mat4LookAt, mat4Multiply, mat4PerspectiveZO, Ray, Sphere, Vector3, type EulerOrder, type Quat } from '.';

const close = (a: ArrayLike<number>, b: ArrayLike<number>, digits = 9) => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) expect(a[i], `${i}번`).toBeCloseTo(b[i], digits);
};

const ORDERS: EulerOrder[] = ['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY'];

/** 예전 three.js(r0.187)가 같은 입력으로 낸 값 (`classes.reference.json`, WebGPU 포팅 8e에 three를 지우기 전 기록) */
const THREE = REFERENCE;

describe('Matrix4 (three판과 같은 값)', () => {
  it('곱·역·행렬식·전치', () => {
    const a = new Matrix4().compose([1, 2, 3], [0.1, 0.2, 0.3, 0.927], [2, 1, 0.5]);
    const b = new Matrix4().makeRotationAxis(new Vector3(1, 1, 0).normalize(), 0.8);
    // three: a = Matrix4().compose(Vector3(1, 2, 3), Quaternion(0.1, 0.2, 0.3, 0.927), Vector3(2, 1, 0.5)), b = makeRotationAxis(Vector3(1, 1, 0).normalize(), 0.8)
    const t = THREE.matrix;
    close(a.clone().multiply(b).elements, t.multiply);
    close(a.clone().premultiply(b).elements, t.premultiply);
    close(a.clone().invert().elements, t.invert);
    expect(a.determinant()).toBeCloseTo(t.determinant, 9);
    close(a.clone().transpose().elements, t.transpose);
    expect(a.getMaxScaleOnAxis()).toBeCloseTo(t.maxScale, 9);
  });

  it('오일러 각 회전 (축 순서 여섯)', () => {
    for (const order of ORDERS) {
      const m = new Matrix4().makeRotationFromEuler(new Euler(0.3, -1.1, 2.0, order));
      close(m.elements, THREE.eulerMatrix[order]);
    }
  });

  it('나누기·lookAt·투영', () => {
    const m = new Matrix4().compose([4, -1, 2], [0.5, -0.5, 0.5, 0.5], [1, 3, 2]);
    const { position, quaternion, scale } = m.decompose();
    close(position, THREE.decompose.position);
    close(quaternion, THREE.decompose.quaternion);
    close(scale, THREE.decompose.scale);
    close(new Matrix4().lookAt([1, 2, 3], [0, 0, 0], [0, 1, 0]).elements, THREE.lookAt);
    // 뷰 행렬은 함수형 mat4LookAt과 같다
    close(new Matrix4().makeView([1, 2, 3], [0, 0.5, 0], [0, 1, 0]).elements, mat4LookAt([1, 2, 3], [0, 0.5, 0], [0, 1, 0]), 6);
    // WebGPU 원근은 mat4PerspectiveZO와, WebGL 원근은 three PerspectiveCamera와 같다
    close(new Matrix4().makePerspective(1.1, 1.6, 0.1, 50).elements, mat4PerspectiveZO(1.1, 1.6, 0.1, 50), 6);
    // three PerspectiveCamera((1.1 * 180) / π, 1.6, 0.1, 50).projectionMatrix
    close(new Matrix4().makePerspective(1.1, 1.6, 0.1, 50, 'webgl').elements, THREE.perspectiveWebgl, 6);
    // three Matrix4().makeOrthographic(-2, 3, 1, -1, 0.5, 9, WebGPUCoordinateSystem)
    close(new Matrix4().makeOrthographic(-2, 3, 1, -1, 0.5, 9, 'webgpu').elements, THREE.orthographicWebgpu);
  });

  it('writeComposed는 compose와 같은 행렬을 배열에 쓴다', () => {
    const out = new Float32Array(20);
    const q: Quat = [0, Math.sin(0.4), 0, Math.cos(0.4)];
    Matrix4.writeComposed(out, 4, [1, 2, 3], q, 0.5);
    close(out.subarray(4), new Matrix4().compose([1, 2, 3], q, [0.5, 0.5, 0.5]).toArray(), 6);
  });
});

describe('Euler (three판과 같은 값)', () => {
  it('행렬·사원수에서 각을 되찾는다', () => {
    for (const order of ORDERS) {
      // three Quaternion().setFromEuler(Euler(0.4, -0.7, 1.2, order))와 그 사원수에서 되찾은 Euler
      const theirs = THREE.euler[order];
      close(new Euler(0.4, -0.7, 1.2, order).toQuaternion(), theirs.quaternion);
      const ours = new Euler().setFromQuaternion(theirs.quaternion as unknown as Quat, order);
      close([ours.x, ours.y, ours.z], theirs.angles);
    }
  });
});

describe('Color (three판과 같은 값, 색 관리 켬)', () => {
  it('hex·CSS 글은 sRGB, setRGB·HSL은 선형', () => {
    const t = THREE.color;
    expect(t.hex.map((c) => c.hex)).toEqual([0xff8800, 0x123456, 0xffffff, 0x000000, 0x7f7f7f]);
    for (const theirs of t.hex) {
      const ours = new Color(theirs.hex);
      close(ours.toArray(), theirs.rgb);
      expect(ours.getHex()).toBe(theirs.getHex);
      expect(ours.getHexString()).toBe(theirs.getHexString);
    }
    close(new Color('#3a7').toArray(), t.css3a7);
    close(new Color('rgb(10, 200, 30)').toArray(), t.cssRgb);
    close(new Color().setHSL(0.6, 0.5, 0.4).toArray(), t.hslLinear);
    close(new Color().setHSL(0.6, 0.5, 0.4, 'srgb').toArray(), t.hslSrgb);
    const ours = new Color(0x3366cc).getHSL();
    close([ours.h, ours.s, ours.l], t.getHSL);
    close(new Color(0x3366cc).offsetHSL(0.1, -0.2, 0.05).toArray(), t.offsetHSL);
    expect(() => new Color('teal')).toThrow(/teal/);
  });
});

describe('linearHex (three new Color(hex)의 r·g·b와 비트까지 같다)', () => {
  it('채널 값 0~255 모두', () => {
    // 기록값은 three new Color(hex)의 r·g·b다 (뽑은 몇 개). 나머지는 three의 sRGB → 선형 식(`SRGBToLinear`)과 견준다.
    // Math.pow 끝자리가 기계마다 한 비트 다를 수 있어 14자리까지 본다 (CI에서 한 비트 달랐다)
    const srgbToLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
    let count = 0;
    for (let v = 0; v < 256; v++) {
      for (const hex of [v << 16, v << 8, v, (v << 16) | ((255 - v) << 8) | ((v * 7) & 255)]) {
        const got = linearHex(hex);
        const want = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => srgbToLinear(c / 255));
        got.forEach((x, i) => expect(x, `${hex} ${i}`).toBeCloseTo(want[i], 14));
        count += 3;
      }
    }
    expect(count).toBe(THREE.linearHex.count);
    for (const [hex, rgb] of Object.entries(THREE.linearHex.samples)) linearHex(Number(hex)).forEach((x, i) => expect(x, hex).toBeCloseTo(rgb[i], 14));
  });
});

describe('Box3·Sphere·Ray', () => {
  it('광선이 상자·구·삼각형·평면에 닿는 거리', () => {
    const ray = new Ray([0, 0, 5], [0, 0, -1]);
    expect(ray.intersectBox(new Box3().set([-1, -1, -1], [1, 1, 1]))).toBeCloseTo(4, 9);
    expect(ray.intersectBox(new Box3().set([2, -1, -1], [3, 1, 1]))).toBeNull();
    expect(new Ray([0, 0, 0], [1, 0, 0]).intersectBox(new Box3().set([-1, -1, -1], [1, 1, 1]))).toBe(0);
    expect(ray.intersectSphere(new Sphere([0, 0, 0], 2))).toBeCloseTo(3, 9);
    expect(ray.intersectPlane([0, 0, 1], 1)).toBeCloseTo(6, 9);
    expect(ray.intersectTriangle([-1, -1, 0], [1, -1, 0], [0, 1, 0])).toBeCloseTo(5, 9);
    // 뒷면 거르기: 반시계(+Z를 보는 면)는 앞에서 보이고, 뒤집으면 걸러진다
    expect(ray.intersectTriangle([-1, -1, 0], [0, 1, 0], [1, -1, 0], true)).toBeNull();
    // three Ray((0, 0, 5), (0, 0, -1)).intersectTriangle(같은 세 점, 뒷면 거르기)가 닿은 z
    expect(THREE.rayTriangleZ).toBeCloseTo(ray.at(5)[2], 9);
  });

  it('카메라 화면 가운데의 광선은 카메라가 보는 쪽을 향한다 (WebGPU 깊이)', () => {
    const projection = new Matrix4().makePerspective(1, 1.5, 0.1, 100);
    const view = new Matrix4().makeView([0, 2, 5], [0, 2, 0], [0, 1, 0]);
    const ray = new Ray().setFromCamera(0, 0, new Matrix4().multiplyMatrices(projection, view).invert());
    close(ray.direction.toTuple(), [0, 0, -1], 6);
    close(ray.origin.toTuple(), [0, 2, 4.9], 5);
  });

  it('경계 구는 상자 가운데에서 가장 먼 점까지', () => {
    const sphere = new Sphere().setFromArray([0, 0, 0, 2, 0, 0, 0, 2, 0]);
    close(sphere.center.toTuple(), [1, 1, 0]);
    expect(sphere.radius).toBeCloseTo(Math.SQRT2, 9);
  });
});

describe('Frustum 깊이 범위', () => {
  it('WebGPU 투영(z 0~w)에서도 가까운 면을 맞게 뽑는다', () => {
    const projection = mat4PerspectiveZO(Math.PI / 2, 1, 1, 10);
    const view = mat4LookAt([0, 0, 0], [0, 0, -1], [0, 1, 0]);
    const frustum = new Frustum().setFromMatrix(mat4Multiply(projection, view), 'webgpu');
    expect(frustum.intersectsSphere(0, 0, -0.5, 0.1)).toBe(false); // 가까운 면 앞
    expect(frustum.intersectsSphere(0, 0, -1.5, 0.1)).toBe(true);
    expect(frustum.containsBox(-0.1, -0.1, -5.1, 0.1, 0.1, -4.9)).toBe(Containment.Inside);
    expect(frustum.intersectsBox(new Box3().set([-0.1, -0.1, -12], [0.1, 0.1, -11]))).toBe(false); // 먼 면 뒤
  });
});
