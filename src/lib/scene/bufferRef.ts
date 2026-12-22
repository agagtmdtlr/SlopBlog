/**
 * render 층 기능이 GPU에서 채우는 저장 버퍼를 가리키는 이름표 (파티클 상태 따위). 텍스처의 `TextureRef`와 같은 꼴로, scene 데이터라 GPU 핸들을 갖지 않는다:
 * 재질의 버퍼 자리에 꽂으면(`Material.setBuffer`) render 층이 그 이름표에 걸린 버퍼(`RenderContext.buffers`)로 묶는다.
 * 아직 없으면 0으로 찬 `vec4f` 한 칸을 읽는다 (docs/lib/scene.md "버퍼 이름표").
 */
export class BufferRef {
  readonly isBufferRef = true as const;

  constructor(readonly label: string) {}
}
