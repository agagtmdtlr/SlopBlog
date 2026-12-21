import manifestJson from '../../../assets/manifest.json';

/**
 * 리소스(텍스처, 모델, 영상) 주소. 리소스 파일은 git에 없고 Cloudflare R2에 해시 이름으로 있다.
 * 목록은 `assets/manifest.json`이고, 리소스를 더하고 고치는 방법은 `assets/README.md`에 있다.
 *
 * - 배포본: `baseUrl + <해시>.<확장자>` (R2 공개 주소, CORS 허용)
 * - 개발 서버: `/__assets/<이름>.<확장자>` (`tools/assets/vitePlugin.mjs`가 로컬 시험 자리 `.assets/local/`의 파일을 먼저,
 *   없으면 캐시나 R2에서 받아 내준다). 이름으로 부르므로 로컬에서 고친 파일과 아직 올리지 않은 초안도 보인다.
 *
 * three.js 로더는 기본으로 `crossOrigin = 'anonymous'`로 요청한다. 직접 `Image`를 만들면 `crossOrigin`을 붙인다.
 */
export interface AssetEntry {
  /** `<해시>.<확장자>`. 초안에는 없다 */
  readonly file?: string;
  readonly bytes?: number;
  readonly kind: string;
  /** 아직 올리지 않은 새 리소스 (개발 서버에서만 보인다) */
  readonly draft?: boolean;
  /** 초안의 확장자 */
  readonly ext?: string;
}

export interface AssetManifest {
  readonly baseUrl: string;
  readonly assets: Readonly<Record<string, AssetEntry>>;
}

/** 리소스 이름 꼴 (`tools/assets/manifest.mjs`의 `ID_PATTERN`과 같아야 한다). 예: `character`, `preview/meadow` */
export const ASSET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** 목록에 있는 리소스 이름. 이름을 잘못 쓰면 타입 검사가 잡는다. */
export type AssetId = Extract<keyof typeof manifestJson.assets, string>;

/** 개발 서버가 리소스를 내주는 경로 (`tools/assets/manifest.mjs`의 `DEV_PREFIX`와 같아야 한다) */
export const DEV_ASSET_PREFIX = '/__assets/';

const manifest = manifestJson as unknown as AssetManifest;

/** 항목의 확장자 (초안은 `ext`, 아니면 파일 이름의 확장자) */
export function assetExtension(entry: AssetEntry): string {
  if (entry.draft) return entry.ext ?? '';
  return /\.([a-z0-9]+)$/.exec(entry.file ?? '')?.[1] ?? '';
}

export function resolveAssetUrl(manifest: AssetManifest, id: string, dev: boolean): string {
  const entry = Object.hasOwn(manifest.assets, id) ? manifest.assets[id] : undefined;
  if (!entry) throw new Error(`리소스 목록에 ${id}가 없습니다 (assets/manifest.json)`);
  if (dev) return `${DEV_ASSET_PREFIX}${id}.${assetExtension(entry)}`;
  if (entry.draft || !entry.file) throw new Error(`${id}는 아직 확정하지 않은 초안입니다 (npm run assets:promote -- ${id})`);
  if (!manifest.baseUrl) throw new Error('assets/manifest.json의 baseUrl(공개 주소)이 비어 있습니다');
  return manifest.baseUrl + entry.file;
}

/** 개발 서버에서 이 페이지가 부른 리소스 이름 (편집기 리소스 칸이 보여 준다) */
const used = new Set<string>();

const resolveAndRecord = (id: string): string => {
  const url = resolveAssetUrl(manifest, id, import.meta.env.DEV);
  if (import.meta.env.DEV) used.add(id);
  return url;
};

export function assetUrl(id: AssetId): string {
  return resolveAndRecord(id);
}

/** 목록의 리소스 항목. 글로 받은 이름(`contents.json` 등)을 확인할 때 쓴다. 없으면 undefined */
export function assetEntryOf(id: string): AssetEntry | undefined {
  return Object.hasOwn(manifest.assets, id) ? manifest.assets[id] : undefined;
}

/** 그 종류(`model`·`texture` 등)의 리소스 이름 (이름 차례). 배포본에서는 초안을 뺀다 */
export function assetIdsOfKind(kind: string): string[] {
  return Object.keys(manifest.assets)
    .filter((id) => manifest.assets[id].kind === kind && (import.meta.env.DEV || !manifest.assets[id].draft))
    .sort();
}

/** 글로 받은 리소스 이름의 주소. 목록에 없으면 빈 글 */
export function findAssetUrl(id: string): string {
  return assetEntryOf(id) ? resolveAndRecord(id) : '';
}

/** 개발 서버에서 이 페이지가 지금까지 부른 리소스 이름들 (배포본은 늘 빈 목록) */
export function usedAssetIds(): string[] {
  return [...used].sort();
}
