/**
 * 후처리 체인의 순서 규칙과 차례 (GPU 없이 계산한다). 두 길(three TSL `node/chain.ts`, gpu `lib/render/post`)이 같은 규칙을 쓰므로
 * 몸통은 render 층 `lib/render/post/passPlan.ts`에 있다 (포팅 단계 5). 이 파일은 옛 자리를 지키는 다시 내보내기다.
 */
export * from '../../render/post/passPlan';
