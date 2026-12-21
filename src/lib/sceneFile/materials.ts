import type { PageStore, Param, ShaderPage, Value } from '../tuning';

/**
 * 편집기에서 만든 씬의 재질 (docs/content/scenes.md "재질", 2026-12-21 사용자 요청: 메쉬와 재질을 나누고 메쉬를 더하면 기본 재질).
 * 재질은 씬 파일의 `materials` 목록에 있고 메쉬(오브젝트)는 쓰는 재질 id만 가진다. 여러 메쉬가 한 재질을 함께 쓴다.
 * three.js·DOM 없음.
 */

/** 기본 재질 id: 새 씬에 늘 있고 지우지 않는다. "＋ 추가"로 넣은 기본 도형이 쓴다 */
export const DEFAULT_MATERIAL = 'default';
/** 모델 파일 오브젝트가 모델에 든 재질(그림 포함)을 그대로 쓴다는 표시. 재질 목록의 id로는 쓰지 않는다 */
export const MODEL_MATERIAL = 'model';
/** 재질 수 상한 */
export const MATERIAL_MAX = 200;
/** 재질 이름 길이 */
export const MATERIAL_LABEL_MAX = 40;

/** 재질 하나 */
export interface SceneMaterial {
  /** 씬 안에서 유일. 메쉬가 이 id로 가리킨다 */
  id: string;
  /** 편집기에 보일 이름 */
  label: string;
  /** 바탕색 (sRGB 0~1) */
  color: [number, number, number];
  roughness: number;
  metalness: number;
}

/** 재질 id 꼴 (영문 소문자로 시작, 소문자·숫자·하이픈, 40자 안) */
const MATERIAL_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const isMaterialId = (id: unknown): id is string => typeof id === 'string' && id.length <= 40 && MATERIAL_ID.test(id);

/** 기본 재질의 처음 값 */
export const defaultMaterial = (): SceneMaterial => ({ id: DEFAULT_MATERIAL, label: '기본 재질', color: [0.8, 0.8, 0.8], roughness: 0.6, metalness: 0 });

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 재질 하나를 읽는다. 틀리면 `where`를 적어 예외 */
export function readSceneMaterial(raw: unknown, where: string): SceneMaterial {
  if (!isObject(raw)) throw new Error(`${where}: 객체여야 한다`);
  const extra = Object.keys(raw).filter((key) => !['id', 'label', 'color', 'roughness', 'metalness'].includes(key));
  if (extra.length > 0) throw new Error(`${where}: 모르는 값 (${extra.join(', ')})`);
  const { id, label, color } = raw;
  if (!isMaterialId(id)) throw new Error(`${where}.id: 영문 소문자로 시작하는 40자 안의 이름이어야 한다`);
  if (id === MODEL_MATERIAL) throw new Error(`${where}.id: ${MODEL_MATERIAL}는 모델에 든 재질 표시라 쓰지 않는다`);
  if (typeof label !== 'string' || label.trim() === '' || label.length > MATERIAL_LABEL_MAX) throw new Error(`${where}.label: 1~${MATERIAL_LABEL_MAX}자 글이어야 한다`);
  if (!Array.isArray(color) || color.length !== 3 || !color.every((c) => typeof c === 'number' && c >= 0 && c <= 1)) throw new Error(`${where}.color: 0~1의 수 3개여야 한다`);
  const unit = (key: 'roughness' | 'metalness'): number => {
    const value = raw[key];
    if (typeof value !== 'number' || !(value >= 0 && value <= 1)) throw new Error(`${where}.${key}: 0~1의 수여야 한다`);
    return value;
  };
  return { id, label, color: [...color] as [number, number, number], roughness: unit('roughness'), metalness: unit('metalness') };
}

/** 재질 목록을 읽는다 (id가 겹치면 예외). 기본 재질이 없으면 맨 앞에 넣는다 */
export function readSceneMaterials(raw: unknown): SceneMaterial[] {
  if (raw === undefined) return [defaultMaterial()];
  if (!Array.isArray(raw)) throw new Error('씬 파일 materials: 배열이어야 한다');
  if (raw.length > MATERIAL_MAX) throw new Error(`씬 파일 materials: ${MATERIAL_MAX}개까지다`);
  const materials = raw.map((item, i) => readSceneMaterial(item, `씬 파일 materials[${i}]`));
  const seen = new Set<string>();
  for (const { id } of materials) {
    if (seen.has(id)) throw new Error(`씬 파일 materials: id ${id}가 겹친다`);
    seen.add(id);
  }
  return seen.has(DEFAULT_MATERIAL) ? materials : [defaultMaterial(), ...materials];
}

/** 재질 칸의 키 (`<재질 id>:<값>`) */
export const materialKey = (id: string, name: MaterialField): string => `${id}:${name}`;

/** 재질 하나의 칸 */
export const MATERIAL_FIELDS = ['label', 'color', 'roughness', 'metalness'] as const;
export type MaterialField = (typeof MATERIAL_FIELDS)[number];

/** 재질 칸 키를 나눈다. 꼴이 아니면 `null` */
export function splitMaterialKey(key: string): { id: string; name: MaterialField } | null {
  const at = key.lastIndexOf(':');
  const name = key.slice(at + 1) as MaterialField;
  return at > 0 && MATERIAL_FIELDS.includes(name) ? { id: key.slice(0, at), name } : null;
}

/** 재질 하나의 튜닝 칸 (기본값은 그 재질의 지금 값) */
export function materialParams(material: SceneMaterial): Record<string, Param> {
  return {
    [materialKey(material.id, 'label')]: { type: 'text', default: material.label, maxLength: MATERIAL_LABEL_MAX, label: '재질 이름', help: '비우면 재질 id' },
    [materialKey(material.id, 'color')]: { type: 'color', default: [...material.color], space: 'srgb', label: '색' },
    [materialKey(material.id, 'roughness')]: { type: 'number', default: material.roughness, min: 0, max: 1, step: 0.01, label: '거칠기', help: '0이면 매끈하게 비치고 1이면 고르게 흩어진다' },
    [materialKey(material.id, 'metalness')]: { type: 'number', default: material.metalness, min: 0, max: 1, step: 0.01, label: '금속성', help: '1이면 쇠처럼 색이 비침에 실린다' },
  };
}

/** 재질 칸의 값 (키 → 값) */
export function materialValues(material: SceneMaterial): Record<string, Value> {
  return {
    [materialKey(material.id, 'label')]: material.label,
    [materialKey(material.id, 'color')]: [...material.color],
    [materialKey(material.id, 'roughness')]: material.roughness,
    [materialKey(material.id, 'metalness')]: material.metalness,
  };
}

/** 칸 값(키 → 값)에 든 재질 id (차례대로) */
export function materialIdsOf(values: Readonly<Record<string, unknown>>): string[] {
  const ids: string[] = [];
  for (const key of Object.keys(values)) {
    const found = splitMaterialKey(key);
    if (found && !ids.includes(found.id)) ids.push(found.id);
  }
  return ids;
}

/** 칸 값에서 재질 하나를 만든다 (빠진 값은 기본 재질 값, 빈 이름은 id) */
export function materialFromValues(id: string, values: Readonly<Record<string, unknown>>): SceneMaterial {
  const base = defaultMaterial();
  const get = (name: MaterialField) => values[materialKey(id, name)];
  const label = get('label');
  const color = get('color');
  const unit = (name: 'roughness' | 'metalness') => {
    const value = get(name);
    return typeof value === 'number' ? value : base[name];
  };
  return {
    id,
    label: typeof label === 'string' && label.trim() ? label.trim() : id,
    color: Array.isArray(color) && color.length === 3 ? ([...color] as [number, number, number]) : base.color,
    roughness: unit('roughness'),
    metalness: unit('metalness'),
  };
}

/** 겹치지 않는 새 재질 id (예: `material-2`) */
export function nextMaterialId(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = 1; ; n++) if (!used.has(`material-${n}`)) return `material-${n}`;
}

/**
 * 재질 페이지 (편집기 오브젝트 탭에서 고친다, `kind: 'objects'`). 씬 파일의 `materials` 목록을 칸 값으로 다시 쓴다.
 * `check`는 쓴 내용 전체를 검사한다 (`readSceneFile`)
 */
export function materialsPage(materials: readonly SceneMaterial[], file: string, fallback: unknown, check: (data: unknown) => void): Omit<ShaderPage, 'params'> & { params: Record<string, Param> } {
  return {
    label: '재질',
    kind: 'objects',
    store: {
      file,
      saved: Object.fromEntries(materials.flatMap((m) => Object.entries(materialValues(m)))),
      write: (values, base) => {
        const data = (isObject(base) ? base : fallback) as Record<string, unknown>;
        const out = { ...data, materials: materialIdsOf(values).map((id) => materialFromValues(id, values)) };
        check(out);
        return out;
      },
    } satisfies PageStore,
    params: Object.fromEntries(materials.flatMap((m) => Object.entries(materialParams(m)))),
  };
}
