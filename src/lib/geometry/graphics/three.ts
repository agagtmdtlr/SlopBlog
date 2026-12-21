/**
 * 공존 기간의 짝 맞추기: three.js `BufferGeometry` ↔ 우리 `Geometry` (결정 N5, docs/lib/geometry.md "three와 짝").
 * - `fromThreeGeometry`: three로 만든 모양을 gpu 길로 그릴 때 (옮기지 않은 빌더·GLTF 메시)
 * - `toThreeGeometry`: `lib/geometry` 빌더로 만든 모양을 three 길에서 쓸 때 (콘텐츠를 옮기기 전에 빌더부터 바꿀 수 있다)
 * 배열은 복사하지 않고 함께 쓴다 (끼워 넣은 three 속성만 풀어서 복사한다). 단계 8에서 three와 함께 지운다.
 */
import { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import { GeometryAttribute, type AttributeArray } from '../attribute';
import { Geometry, makeIndex, type Topology } from '../geometry';

/** three 속성 이름과 우리 속성 이름은 같다 (표준 의미: position·normal·uv·tangent·color·uv1·skinIndex·skinWeight) */
export function fromThreeGeometry(source: BufferGeometry, topology: Topology = 'triangle-list'): Geometry {
  const geometry = new Geometry(source.name || source.type);
  for (const [name, attribute] of Object.entries(source.attributes)) {
    if (attribute instanceof InterleavedBufferAttribute) {
      const data = attribute.data;
      geometry.setAttribute(name, new GeometryAttribute(data.array as AttributeArray, attribute.itemSize, attribute.normalized, data.stride, attribute.offset));
    } else {
      geometry.setAttribute(name, new GeometryAttribute((attribute as BufferAttribute).array as AttributeArray, attribute.itemSize, attribute.normalized));
    }
  }
  if (source.index) {
    const array = source.index.array;
    geometry.setIndex(array instanceof Uint16Array || array instanceof Uint32Array ? array : makeIndex(array));
  }
  for (const group of source.groups) geometry.addGroup(group.start, group.count, group.materialIndex ?? 0);
  geometry.topology = topology;
  return geometry;
}

export function toThreeGeometry(geometry: Geometry): BufferGeometry {
  const out = new BufferGeometry();
  out.name = geometry.label;
  for (const [name, attribute] of geometry.attributes) {
    const flat = attribute.interleaved ? attribute.compact() : attribute;
    out.setAttribute(name, new BufferAttribute(flat.array, flat.itemSize, flat.normalized));
  }
  if (geometry.index) out.setIndex(new BufferAttribute(geometry.index, 1));
  for (const group of geometry.groups) out.addGroup(group.start, group.count, group.material);
  return out;
}
