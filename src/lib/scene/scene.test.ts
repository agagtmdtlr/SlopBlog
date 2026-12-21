import { describe, expect, it } from 'vitest';
import { boxGeometry } from '../geometry';
import { Matrix4, Ray } from '../math';
import { Camera, InstanceSet, Material, Mesh, Node, Scene, SceneLights, intersectMeshes } from '.';

const close = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i], 5);
};

describe('scene 층 노드', () => {
  it('월드 행렬은 부모 × 지역이고, 바뀐 노드와 그 아래만 다시 계산한다', () => {
    const root = new Scene();
    const parent = new Node('parent').setPosition(1, 0, 0);
    const child = new Node('child').setPosition(0, 2, 0).setScale(2);
    const other = new Node('other');
    root.add(parent.add(child), other);
    root.updateWorld();
    close(child.world, new Matrix4().compose([1, 2, 0], [0, 0, 0, 1], [2, 2, 2]).toArray());
    const versions = [parent.worldVersion, child.worldVersion, other.worldVersion];
    root.updateWorld();
    expect([parent.worldVersion, child.worldVersion, other.worldVersion]).toEqual(versions);
    parent.setPosition(5, 0, 0);
    root.updateWorld();
    expect(parent.worldVersion).toBe(versions[0] + 1);
    expect(child.worldVersion).toBe(versions[1] + 1);
    expect(other.worldVersion).toBe(versions[2]);
    expect(child.world[12]).toBeCloseTo(5);
  });

  it('같은 값을 다시 넣으면 더럽히지 않고, 옮겨 달면 새 부모를 따른다', () => {
    const a = new Node().setPosition(1, 0, 0);
    const b = new Node().setPosition(0, 0, 3);
    const c = new Node();
    a.add(c);
    a.updateWorld();
    b.updateWorld();
    const version = c.worldVersion;
    c.setPosition(0, 0, 0);
    a.updateWorld();
    expect(c.worldVersion).toBe(version);
    b.add(c);
    expect(a.children).not.toContain(c);
    expect(c.parent).toBe(b);
    b.updateWorld();
    expect(c.world[14]).toBeCloseTo(3);
    expect(() => c.add(b)).toThrow(/고리/);
  });

  it('꺼진 노드 아래는 훑지 않고, userData 자리가 있다', () => {
    const root = new Scene();
    const hidden = new Node('hidden');
    hidden.visible = false;
    hidden.add(new Node('under'));
    root.add(hidden, new Node('shown'));
    const seen: string[] = [];
    root.traverseVisible((n) => seen.push(n.name));
    expect(seen).toEqual(['', 'shown']);
    hidden.userData.selectable = true;
    expect(hidden.userData.selectable).toBe(true);
  });
});

describe('scene 층 고르기', () => {
  it('광선이 닿은 가장 가까운 메시를 고른다 (보이지 않는 판도)', () => {
    const material = new Material('test', {});
    const near = new Mesh(boxGeometry({ width: 1, height: 1, depth: 1 }), material).setPosition(0, 0, -3);
    const far = new Mesh(boxGeometry({ width: 1, height: 1, depth: 1 }), material).setPosition(0, 0, -6);
    near.visible = false;
    const root = new Node().add(far, near);
    root.updateWorld();
    const hit = intersectMeshes(new Ray([0, 0, 0], [0, 0, -1]), [far, near]);
    expect(hit?.mesh).toBe(near);
    expect(hit?.distance).toBeCloseTo(2.5, 6);
    expect(intersectMeshes(new Ray([0, 5, 0], [0, 0, -1]), [far, near])).toBeNull();
  });
});

describe('scene 층 재질·인스턴스·카메라', () => {
  it('재질은 값이 바뀔 때만 version, 텍스처·변형은 layoutVersion을 올린다', () => {
    const m = new Material('unlit', { color: [1, 0, 0] });
    expect(m.version).toBe(0);
    m.set('color', [1, 0, 0]);
    expect(m.version).toBe(0);
    m.set('color', [0, 1, 0]).set('opacity', 0.5);
    expect(m.version).toBe(2);
    m.define('FOG', true).define('FOG', true).define('LEVELS', 3);
    expect(m.layoutVersion).toBe(2);
    expect(m.defines()).toEqual([['FOG', true], ['LEVELS', 3]]);
    m.define('FOG', false);
    expect(m.defines()).toEqual([['LEVELS', 3]]);
  });

  it('인스턴스 묶음은 스키마대로 칸을 끼우고, 자리가 모자라면 늘린다', () => {
    const set = new InstanceSet(boxGeometry(), new Material('unlit'), ['instanceMatrix', 'instanceColor'], 2);
    expect(set.stride).toBe(19);
    set.setCount(2).setMatrix(1, [1, 2, 3], [0, 0, 0, 1], 2).setColor(1, [0.5, 0.25, 1]);
    expect(Array.from(set.data.subarray(19 + 12, 19 + 19))).toEqual([1, 2, 3, 1, 0.5, 0.25, 1]);
    const version = set.version;
    set.setCount(5);
    expect(set.capacity).toBe(8);
    expect(set.data[19 + 16]).toBeCloseTo(0.5);
    expect(set.version).toBe(version + 1);
    expect(() => set.setData(0, [1])).toThrow(/instanceData/);
    expect(() => new InstanceSet(boxGeometry(), new Material('unlit'), ['instanceColor', 'instanceColor'])).toThrow(/겹칩니다/);
  });

  it('자유 값 속성(instanceData·instanceData1·instanceTag)은 offsetOf로 자리를 찾아 바로 쓴다', () => {
    const set = new InstanceSet(boxGeometry(), new Material('unlit'), ['instanceData', 'instanceData1', 'instanceTag'], 4);
    expect(set.stride).toBe(10);
    expect([set.offsetOf('instanceData'), set.offsetOf('instanceData1'), set.offsetOf('instanceTag')]).toEqual([0, 4, 8]);
    expect(() => set.offsetOf('instanceColor')).toThrow(/instanceColor/);
  });

  it('메시는 지오메트리·재질을 갖고, 카메라는 WebGPU 깊이(0~1) 투영을 만든다', () => {
    const mesh = new Mesh(boxGeometry(), new Material('unlit'));
    expect(mesh.kind).toBe('mesh');
    const camera = new Camera().setFromView({ position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fovY: Math.PI / 3, near: 1, far: 100 });
    camera.update(2);
    const e = camera.viewProjection.elements;
    // 가까운 면 위의 점은 깊이 0, 먼 면 위의 점은 깊이 1
    const depth = (z: number) => (e[2] * 0 + e[6] * 0 + e[10] * z + e[14]) / (e[3] * 0 + e[7] * 0 + e[11] * z + e[15]);
    expect(depth(9)).toBeCloseTo(0, 5);
    expect(depth(-90)).toBeCloseTo(1, 5);
  });
});

describe('빛 묶음 (SceneLights)', () => {
  it('값이 바뀔 때만 version을 올리고, 환경에서 해·하늘·땅을 옮겨 담는다', () => {
    const lights = SceneLights.fromEnvironment({ lightDirection: [0, 1, 0], lightColor: [2, 2, 2], skyColor: [0.4, 0.5, 0.6], groundColor: [0.1, 0.1, 0.1], background: [0, 0, 0] });
    expect(lights.sun.color).toEqual([2, 2, 2]);
    expect(lights.ambient.sky).toEqual([0.4, 0.5, 0.6]);
    const version = lights.version;
    lights.setSun([0, 1, 0], [2, 2, 2]).setAmbient([0.4, 0.5, 0.6], [0.1, 0.1, 0.1]);
    expect(lights.version).toBe(version);
    lights.setRoom(0.5).setShadow({ center: [0, 0, 0], radius: 4 });
    expect(lights.version).toBe(version + 2);
    expect(lights.sun.shadow?.radius).toBe(4);
    expect(lights.room).toBe(0.5);
  });
});
