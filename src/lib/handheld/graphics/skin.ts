import type { Material, Texture } from 'three';
import type { PlasticOptions } from '../skin';

export { COLORS, type Finish, type PlasticOptions } from '../skin';

/**
 * 게임기에 입히는 재질. 모양은 여기(`lib/handheld`)에 있고, 빛과 마감은 쓰는 콘텐츠가 정한다.
 */
export interface HandheldSkin {
  /** 파츠 하나의 플라스틱 재질 */
  plastic(options: PlasticOptions): Material;
  /** 조명을 받지 않는 그림 (액정, 제목 스티커). `transparent`면 그림의 알파로 비친다 */
  picture(canvas: HTMLCanvasElement, transparent: boolean): { readonly material: Material; readonly texture: Texture };
}
