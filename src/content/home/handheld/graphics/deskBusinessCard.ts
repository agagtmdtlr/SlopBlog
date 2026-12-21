import type { Group } from 'three';
import { businessCardNode } from '../look/businessCard';
import { homeThreeObject } from './homeThree';

export { BUSINESS_CARD, CARD_TEXT, SUNSET_MARK, businessCardFootprint, businessCardGeometry, businessCardSpec, drawBusinessCardAtlas } from '../look/businessCard';

export interface DeskBusinessCard {
  readonly group: Group;
}

/** 명함꽂이에 세운 명함 (three 길). 모양·그림·재질은 `look/businessCard.ts`의 scene 노드 한 벌이다 */
export function createDeskBusinessCard(): DeskBusinessCard {
  return { group: homeThreeObject(businessCardNode()) as Group };
}
