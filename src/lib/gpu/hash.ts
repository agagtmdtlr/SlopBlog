/**
 * 짧은 문자열 해시 (FNV-1a 32비트, 16진수 8자리). 셰이더 변형·꼭짓점 레이아웃을 파이프라인 키에 넣을 때 쓴다.
 * 같은 문자열 = 같은 해시라 키가 짧아진다. 부딪힘을 피하려면 원문도 키 옆에 둔다 (캐시는 원문 키로 찾는다).
 */
export function hashString(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
