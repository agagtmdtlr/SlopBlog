/**
 * 사이트 버전 (docs/lib/profiler/version.md "버전"). 빌드가 커밋에서 정한 버전을 `import.meta.env.VITE_GAMEBLOG_VERSION`으로 받고
 * (`tools/version/version.mjs`), 배포 사이트에서는 같이 낸 `version.json`을 캐시 없이 다시 받아 더 새 배포가 나왔는지 본다.
 */

/**
 * 빌드 하나의 버전. `name`은 날짜 버전명 `2026.12.14-3`(서울 날짜와 그날 몇 번째 main 커밋인지),
 * `build`는 main 커밋 수(늘기만 한다, 배포끼리 앞뒤를 견줄 때), `pr`은 들어간 가장 최근 PR 번호, `time`은 커밋 시각(ISO)
 */
export interface BuildVersion {
  name: string | null;
  build: number | null;
  pr: number | null;
  commit: string;
  time: string | null;
  dev: boolean;
}

/** 배포된 버전과 견준 결과. `checking`은 아직 받는 중, `unknown`은 받지 못함, `newer`는 더 새 배포가 있음 */
export type VersionCheck =
  | { state: 'checking' }
  | { state: 'latest' }
  | { state: 'newer'; deployed: BuildVersion }
  | { state: 'unknown' };

/** 빌드가 낸 버전 파일 이름 (`tools/version/version.mjs`의 `VERSION_FILE`) */
export const VERSION_FILE = 'version.json';

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

/** 글이나 객체를 버전으로 읽는다. 모양이 틀리면 null */
export function parseVersion(value: unknown): BuildVersion | null {
  let data = value;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const v = data as Record<string, unknown>;
  if (typeof v.commit !== 'string' || !v.commit) return null;
  return {
    name: typeof v.name === 'string' && v.name ? v.name : null,
    build: isCount(v.build) ? v.build : null,
    pr: isCount(v.pr) ? v.pr : null,
    commit: v.commit,
    time: typeof v.time === 'string' ? v.time : null,
    dev: v.dev === true,
  };
}

/** 이 페이지의 버전. 빌드가 넣지 않았으면(테스트) null */
export function currentVersion(): BuildVersion | null {
  return parseVersion(import.meta.env.VITE_GAMEBLOG_VERSION);
}

/** 사람이 따라갈 버전명: `2026.12.14-3`. 없으면 `v번호`, 그것도 없으면 커밋 */
export function versionName(version: BuildVersion): string {
  return version.name ?? (version.build !== null ? `v${version.build}` : version.commit);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 커밋 시각을 이 브라우저의 시간대로 `14:21`처럼 적는다 (날짜는 버전명에 있다) */
export function formatVersionTime(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 버전 한 줄의 몸: `2026.12.14-3  #101  a0e8a26  14:21` (개발 서버는 끝에 `dev`) */
export function describeVersion(version: BuildVersion): string {
  const name = versionName(version);
  const parts = [name];
  if (version.pr !== null) parts.push(`#${version.pr}`);
  if (name !== version.commit) parts.push(version.commit);
  const time = formatVersionTime(version.time);
  if (time) parts.push(time);
  if (version.dev) parts.push('dev');
  return parts.join('  ');
}

/** 자세한 표시의 버전 줄. 배포와 견준 결과를 끝에 붙인다 */
export function formatVersionLine(version: BuildVersion | null, check: VersionCheck): string {
  if (!version) return 'VER  --';
  const tail =
    version.dev ? ''
    : check.state === 'latest' ? '  latest'
    : check.state === 'newer' ? `  new ${versionName(check.deployed)}: reload`
    : check.state === 'checking' ? '  ..'
    : '';
  return `VER  ${describeVersion(version)}${tail}`;
}

/** 기본 표시(FPS 줄 끝)의 버전명: `2026.12.14-3`, 더 새 배포가 있으면 `2026.12.14-3  new 2026.12.14-4: reload`, 개발 서버는 끝에 ` dev`. 버전이 없으면 빈 글 */
export function formatVersionTag(version: BuildVersion | null, check: VersionCheck): string {
  if (!version) return '';
  const name = versionName(version);
  if (version.dev) return `${name} dev`;
  return check.state === 'newer' ? `${name}  new ${versionName(check.deployed)}: reload` : name;
}

/** 배포된 버전과 견준다. 커밋이 같으면 최신, 다르면 받은 쪽이 더 새 배포다 (배포는 main을 앞으로만 옮긴다) */
export function compareVersion(current: BuildVersion, deployed: BuildVersion | null): VersionCheck {
  if (!deployed) return { state: 'unknown' };
  if (deployed.commit === current.commit) return { state: 'latest' };
  if (current.build !== null && deployed.build !== null && deployed.build < current.build) return { state: 'latest' };
  return { state: 'newer', deployed };
}

/**
 * 배포된 `version.json`을 받는다. 브라우저·CDN 캐시를 거치지 않게 `no-store`와 시각 쿼리를 붙인다
 * (GitHub Pages는 페이지를 10분 캐시해서, 배포 직후에도 옛 페이지가 열릴 수 있다).
 */
export async function fetchDeployedVersion(
  fetchFn: typeof fetch = fetch,
  base: string = document.baseURI,
  now: number = Date.now(),
): Promise<BuildVersion | null> {
  try {
    const url = new URL(VERSION_FILE, base);
    url.searchParams.set('t', String(now));
    const response = await fetchFn(url.toString(), { cache: 'no-store' });
    if (!response.ok) return null;
    return parseVersion(await response.json());
  } catch {
    return null;
  }
}
