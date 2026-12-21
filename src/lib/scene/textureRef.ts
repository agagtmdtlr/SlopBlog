/**
 * render 층 기능이 GPU에서 만드는 텍스처를 가리키는 이름표 (환경 큐브 맵, 반사·모니터 화면 따위). scene 데이터라 GPU 핸들을 갖지 않는다:
 * 재질 텍스처 자리에 꽂으면(`Material.setTexture`) render 층이 그 이름표에 걸린 GPU 텍스처(`RenderContext.textures`)로 묶는다.
 * 아직 만들어지지 않았으면 자리의 기본값(2D 흰색, 큐브 검정)을 읽는다 (docs/lib/scene.md "텍스처 이름표").
 */
export class TextureRef {
  readonly isTextureRef = true as const;

  constructor(
    readonly label: string,
    /** 셰이더 자리의 모양 (`TextureSlot.dimension`과 같아야 한다) */
    readonly dimension: '2d' | 'cube' = '2d',
  ) {}
}
