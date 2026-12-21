import { debugControls } from '../../../profiler';

/**
 * 불투명 PBR 우버 셰이더 켜짐 여부 (docs/lib/shading.md "노드 빌드 공유", docs/plans/progressiveLoad.md 결정 P7).
 * 켜면 표면 무늬 코드를 모든 재질에 넣어 구조 가짓수를 줄인다 (35 → 20종). 기본은 꺼짐이다: 폰 트레이스 한 쌍에서 이득이 확인되지 않았고
 * (`home:compile` 켬 6.5초, 끔 4.9초, 표본 하나라 유의하지 않음) 셰이더가 커지는 위험이 있어 옛 동작을 기본으로 둔다. 비교하려고 주소 `?uber=1`로 켤 수 있다.
 */
let enabled: boolean | null = null;

export function pbrUber(): boolean {
  if (enabled === null) {
    enabled = typeof location !== 'undefined' && new URLSearchParams(location.search).get('uber') === '1';
    // 디버그 패널 `url` 줄: 누르면 `?uber=1`을 붙이고 떼어 다시 불러온다
    if (typeof location !== 'undefined') debugControls.flag({ param: 'uber', on: enabled, onValue: '1', offValue: null });
  }
  return enabled;
}

/** 테스트용: 켜짐 여부를 정한다 */
export function setPbrUber(value: boolean | null): void {
  enabled = value;
}
