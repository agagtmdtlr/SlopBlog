import { assetUrl } from '../../../../lib/assets/assetUrl';
import type { ImageTexture } from '../../../../lib/texture';
import { drawnImage } from './canvasImage';

/**
 * 방 바닥 널판의 노멀·거칠기 그림 (ambientCG `Planks037A`, CC0: 재배포·사용에 제한이 없다, docs/content/home/room.md "바닥 재질").
 * 색은 기존 바닥 그림(`SPECKLES.floor`)을 그대로 두고 널 틈·결·옹이 요철(노멀)과 거칠기 변화만 얹는다.
 * 그림은 R2에서 받아 오므로 그 전까지는 판판한 한 점 그림이 자리를 지키고, 받으면 바꿔 끼운다 (`loaded`가 끝나면 바뀐 뒤다).
 * 거칠기 그림은 평균을 1로 맞춰 둔 값이라 재질의 `roughness`가 그대로 평균 거칠기다 (G만 쓰고 B는 금속성 0).
 */
export interface FloorPlanks {
  readonly normalMap: ImageTexture;
  readonly metalRoughMap: ImageTexture;
  readonly loaded: Promise<void>;
}

function placeholder(color: string, label: string): ImageTexture {
  return drawnImage(
    1,
    1,
    (ctx) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    },
    { colorSpace: 'linear', repeat: true, flipY: false, anisotropy: 8, label },
  );
}

function swap(texture: ImageTexture, url: string): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  return image
    .decode()
    .then(() => texture.setImage(image))
    .catch((error: unknown) => {
      console.warn('바닥 널판 그림을 불러오지 못했다', error);
    });
}

export function floorPlanks(): FloorPlanks {
  const normalMap = placeholder('#8080ff', 'floor-planks-normal');
  const metalRoughMap = placeholder('#ffff00', 'floor-planks-rough');
  const loaded = Promise.all([swap(normalMap, assetUrl('handheld/floor-planks-normal')), swap(metalRoughMap, assetUrl('handheld/floor-planks-rough'))]).then(() => undefined);
  return { normalMap, metalRoughMap, loaded };
}
