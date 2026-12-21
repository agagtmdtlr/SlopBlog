/**
 * 지오메트리 합치기와 같은 꼭짓점 묶기 (three.js 예제 `BufferGeometryUtils`의 `mergeGeometries`·`mergeVertices`와 같은 식, MIT, 결정 N5).
 * 맞지 않는 것(색인 있음·없음 섞임, 속성 이름·형식이 다름)은 `null` 대신 오류로 알린다. GPU와 DOM에 의존하지 않는다.
 */
import { GeometryAttribute, type AttributeArray, type AttributeName } from './attribute';
import { Geometry, makeIndex } from './geometry';

/** 같은 이름의 속성들을 한 배열로 잇는다 (끼워 넣은 속성은 풀어서) */
function mergeAttributes(name: AttributeName, attributes: readonly GeometryAttribute[]): GeometryAttribute {
  const first = attributes[0];
  const ctor = first.array.constructor as new (n: number) => AttributeArray;
  let length = 0;
  for (const attribute of attributes) {
    if (attribute.array.constructor !== ctor || attribute.itemSize !== first.itemSize || attribute.normalized !== first.normalized) {
      throw new Error(`합칠 속성 ${name}의 형식이 다릅니다 (${first.format} / ${attribute.format})`);
    }
    length += attribute.count * attribute.itemSize;
  }
  const out = new ctor(length);
  let offset = 0;
  for (const attribute of attributes) {
    const flat = attribute.interleaved ? attribute.compact() : attribute;
    out.set(flat.array.subarray(0, flat.count * flat.itemSize), offset);
    offset += flat.count * flat.itemSize;
  }
  return new GeometryAttribute(out, first.itemSize, first.normalized);
}

/**
 * 지오메트리 여러 개를 하나로 (그리기 호출을 줄인다). `useGroups`면 원래 지오메트리마다 재질 칸 하나(번호 = 차례)를 둔다.
 * 모두 같은 속성 이름을 갖고, 모두 색인이 있거나 모두 없어야 한다.
 */
export function mergeGeometries(geometries: readonly Geometry[], useGroups = false): Geometry {
  if (geometries.length === 0) throw new Error('합칠 지오메트리가 없습니다');
  const indexed = geometries[0].index !== null;
  const names = [...geometries[0].attributes.keys()];
  const merged = new Geometry('merged');
  let offset = 0;
  geometries.forEach((geometry, i) => {
    if ((geometry.index !== null) !== indexed) throw new Error(`${i}번 지오메트리: 색인이 있는 것과 없는 것을 섞을 수 없습니다`);
    const own = [...geometry.attributes.keys()];
    if (own.length !== names.length || own.some((name) => !names.includes(name))) {
      throw new Error(`${i}번 지오메트리: 속성 이름이 다릅니다 (${own.join(', ')} / ${names.join(', ')})`);
    }
    if (useGroups) {
      const count = indexed ? geometry.index!.length : geometry.vertexCount;
      merged.addGroup(offset, count, i);
      offset += count;
    }
  });
  if (indexed) {
    const indices: number[] = [];
    let base = 0;
    for (const geometry of geometries) {
      for (const index of geometry.index!) indices.push(index + base);
      base += geometry.vertexCount;
    }
    merged.setIndex(makeIndex(indices));
  }
  for (const name of names) merged.setAttribute(name, mergeAttributes(name, geometries.map((g) => g.attribute(name))));
  merged.topology = geometries[0].topology;
  return merged;
}

/**
 * 모든 속성 값이 `tolerance` 안에서 같은 꼭짓점을 하나로 묶고 색인을 다시 만든다 (평평한 법선이면 묶이지 않는다).
 * 재질 칸은 그대로 둔다.
 */
export function mergeVertices(geometry: Geometry, tolerance = 1e-4): Geometry {
  tolerance = Math.max(tolerance, Number.EPSILON);
  const lookup = new Map<string, number>();
  const index = geometry.index;
  const count = index ? index.length : geometry.vertexCount;
  const names = [...geometry.attributes.keys()];
  const attributes = names.map((name) => geometry.attribute(name));
  const exponent = Math.log10(1 / tolerance);
  const multiplier = Math.pow(10, exponent);
  const additive = tolerance * 0.5 * multiplier;
  const sources: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const v = index ? index[i] : i;
    let hash = '';
    for (const attribute of attributes) {
      for (let k = 0; k < attribute.itemSize; k++) hash += `${Math.trunc(attribute.get(v, k) * multiplier + additive)},`;
    }
    const found = lookup.get(hash);
    if (found !== undefined) indices.push(found);
    else {
      lookup.set(hash, sources.length);
      indices.push(sources.length);
      sources.push(v);
    }
  }
  const out = new Geometry(geometry.label);
  names.forEach((name, i) => out.setAttribute(name, attributes[i].gather(sources)));
  out.setIndex(makeIndex(indices));
  out.groups = geometry.groups.map((g) => ({ ...g }));
  out.topology = geometry.topology;
  return out;
}
