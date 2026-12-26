// 사이트 버전: 빌드한 커밋에서 버전을 정해 페이지와 `version.json`에 넣는다 (docs/lib/profiler/version.md "버전").
// 버전명(`name`)은 날짜 버전 `2026.12.14-3`: 커밋한 날(서울 시각)과 그날 main에 들어간 몇 번째 커밋인지 (2026-12-14 사용자 결정).
// 번호(`build`)는 main의 첫 부모 커밋 수라 main에 무엇이 들어갈 때마다 하나씩 는다 (배포끼리 앞뒤를 견줄 때 쓴다).
// 얕은 clone이면 셀 수 없어 번호와 그날 순번을 비운다.
import { execFileSync } from 'node:child_process';

/** 페이지에 내려 주는 열쇠 (`src/lib/profiler/version.ts`가 읽는다) */
export const VERSION_ENV = 'VITE_GAMEBLOG_VERSION';
/** 빌드 결과에 함께 내는 파일. 열린 페이지가 이것을 다시 받아 더 새 배포가 있는지 본다 */
export const VERSION_FILE = 'version.json';
/** "PR #N"과 그날 순번을 찾을 때 거슬러 볼 첫 부모 커밋 수 */
const SEARCH_DEPTH = 300;
/** 버전명의 날짜를 정하는 시간대 (사이트 주인이 사는 곳) */
export const VERSION_TIME_ZONE = 'Asia/Seoul';

/** ISO 시각 → 그 시간대의 날 `2026.12.14`. 읽지 못하면 null */
export function dayOf(iso, timeZone = VERSION_TIME_ZONE) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}.${parts.month}.${parts.day}`;
}

/**
 * 날짜 버전명. `times`는 HEAD부터 거슬러 간 첫 부모 커밋 시각들(ISO). 첫 것과 같은 날인 커밋 수가 그날 순번이다.
 * 목록이 그날 안에서 끊기면(얕은 clone) 순번을 셀 수 없어 날짜만 낸다.
 */
export function dateVersionName(times, { complete = true, timeZone = VERSION_TIME_ZONE } = {}) {
  const day = times.length ? dayOf(times[0], timeZone) : null;
  if (!day) return null;
  let index = 0;
  while (index < times.length && dayOf(times[index], timeZone) === day) index += 1;
  if (index === times.length && !complete) return day;
  return `${day}-${index}`;
}

/** 첫 부모 커밋 메시지들(`%B`를 NUL로 나눈 것)에서 가장 최근의 `PR #N`. pr.yml의 병합 커밋이 본문에 적는다. 없으면 null */
export function findPrNumber(log) {
  for (const body of log.split('\0')) {
    const match = /^PR #(\d+)\s*$/m.exec(body);
    if (match) return Number(match[1]);
  }
  return null;
}

/** git에서 읽은 값으로 버전을 만든다. `dev`는 개발 서버 */
export function makeVersion({ commit, time, shallow, count, log, times = [], dev }) {
  const build = !shallow && Number.isInteger(count) && count > 0 ? count : null;
  // 얕은 clone에서 받은 커밋이 다 같은 날이면 그 앞에 같은 날 커밋이 더 있을 수 있어 순번을 믿지 않는다
  const name = dateVersionName(times, { complete: !shallow });
  return { name, build, pr: log ? findPrNumber(log) : null, commit: commit || 'unknown', time: time || null, dev: Boolean(dev) };
}

/** 지금 폴더의 git HEAD로 버전을 읽는다. git이 없으면 커밋을 `unknown`으로 둔다 */
export function readVersion({ root = process.cwd(), dev = false } = {}) {
  const git = (...args) => {
    try {
      return execFileSync('git', args, { cwd: root, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return '';
    }
  };
  return makeVersion({
    commit: git('rev-parse', '--short=7', 'HEAD'),
    time: git('log', '-1', '--format=%cI', 'HEAD'),
    shallow: git('rev-parse', '--is-shallow-repository') === 'true',
    count: Number(git('rev-list', '--first-parent', '--count', 'HEAD')),
    log: git('log', '--first-parent', `-n${SEARCH_DEPTH}`, '--format=%B%x00', 'HEAD'),
    times: git('log', '--first-parent', `-n${SEARCH_DEPTH}`, '--format=%cI', 'HEAD').split('\n').filter(Boolean),
    dev,
  });
}

/** 빌드와 개발 서버에 버전을 넣는 vite 플러그인. 빌드는 `version.json`도 낸다. 테스트(vitest)에서는 넣지 않는다 */
export function buildVersion({ env = process.env } = {}) {
  let version = null;
  return {
    name: 'gameblog-build-version',
    apply: () => !env.VITEST,
    config(config, { command }) {
      version = readVersion({ root: config.root ?? process.cwd(), dev: command === 'serve' });
      return { define: { [`import.meta.env.${VERSION_ENV}`]: JSON.stringify(JSON.stringify(version)) } };
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: VERSION_FILE, source: `${JSON.stringify(version)}\n` });
    },
  };
}
