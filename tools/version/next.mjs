// PR이 지금 main에 들어가면 받을 배포 버전명 (예: `2026.12.21-5`). PR 본문에 적는다 (사용자 요청 2026-12-14, docs/lib/profiler/version.md "버전").
// origin/main의 오늘(서울) 첫 부모 커밋 수 + 1. 먼저 들어가는 PR이 있으면 번호가 그만큼 밀린다.
//   npm run version:next            (먼저 git fetch origin main)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dayOf } from './version.mjs';

/** 오늘 날과 main의 첫 부모 커밋 시각들(최신부터, ISO)로 다음 버전명 */
export function nextVersionName(now, times) {
  const day = dayOf(now);
  let count = 0;
  while (count < times.length && dayOf(times[count]) === day) count += 1;
  return `${day}-${count + 1}`;
}

function main() {
  const out = execFileSync('git', ['log', 'origin/main', '--first-parent', '-n', '200', '--format=%cI'], { windowsHide: true, encoding: 'utf8' });
  console.log(nextVersionName(new Date().toISOString(), out.split('\n').filter(Boolean)));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
