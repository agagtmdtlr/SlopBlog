import type { SphereHeightField } from './sphereHeightField';

/**
 * 높이를 위도·경도 격자(등장방형)로 펼친다 (docs/lib/heightField.md "높이 그림"). 셰이더가 표면 자리의 방향으로 땅 높이를 읽게 한다
 * (바다의 얕은 곳·해안 거품). 칸 (i, j)의 가운데가 경도 `(i + 0.5) / width · 2π - π`, 위도 `((j + 0.5) / height - 0.5) · π`이고,
 * j = 0이 남극 쪽이다 (텍스처 v = 0). 방향은 `[cos위도·cos경도, sin위도, cos위도·sin경도]`. GPU·DOM에 의존하지 않는다.
 */
export function equirectHeights(field: SphereHeightField, width: number, height: number, out = new Float32Array(width * height)): Float32Array {
  for (let j = 0; j < height; j++) {
    const lat = ((j + 0.5) / height - 0.5) * Math.PI;
    const c = Math.cos(lat);
    const y = Math.sin(lat);
    for (let i = 0; i < width; i++) {
      const lon = ((i + 0.5) / width) * Math.PI * 2 - Math.PI;
      out[j * width + i] = field.heightAt([c * Math.cos(lon), y, c * Math.sin(lon)]);
    }
  }
  return out;
}

/** 방향(길이 상관없음)의 등장방형 텍스처 좌표 (u 0~1 경도, v 0~1 위도). 셰이더 `equirectUv`와 같은 식 */
export function equirectUv(direction: readonly [number, number, number]): [number, number] {
  const [x, y, z] = direction;
  const length = Math.hypot(x, y, z) || 1;
  const lon = Math.atan2(z, x);
  const lat = Math.asin(Math.max(-1, Math.min(1, y / length)));
  return [lon / (Math.PI * 2) + 0.5, lat / Math.PI + 0.5];
}
