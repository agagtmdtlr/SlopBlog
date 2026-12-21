import { caseMaterialSpec, type CaseMaterialOptions } from '../look/caseMaterial';
import { homeMaterial } from './homeMaterial';
import type { PbrMaterial } from './pbr';

export { caseMaterialSpec, caseSceneMaterial, type CaseMaterialOptions } from '../look/caseMaterial';

/** 케이스 재질 (three 길) */
export function caseMaterial(options: CaseMaterialOptions): PbrMaterial {
  return homeMaterial(caseMaterialSpec(options));
}
