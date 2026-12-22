// 핫스팟: 여러 세션이 함께 고쳐 자주 부딪히는 곳 (docs/rules.md "병렬 작업", docs/dev/workflow.md M29).
// 목록은 실제 충돌 기록(conflicts.log의 sync 충돌, 그때 쓰던 반영 도구의 rebase 충돌)에서 골랐다 (2026-12-13).
// check가 이 브랜치가 핫스팟을 어떻게 고쳤는지, 같은 핫스팟을 고치는 다른 진행 중 브랜치가 있는지 알린다 (막지 않는다).
// task:report는 sync 충돌 기록에서 자주 부딪힌 파일 순위를 보여 준다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isEditorValueFile } from '../tuning/save.mjs';

/** 핫스팟. appendOnly면 있던 줄을 고치거나 지우지 않고 덧붙이기만 한다 (문서 병합 드라이버가 덧붙이기끼리는 둘 다 살린다) */
export const HOTSPOTS = [
  {
    name: '문서 색인',
    match: (file) => file === 'docs/README.md',
    rule: '표는 병합할 때 자동으로 만든다. 표를 고치지 말고 그 기능 문서의 색인 줄(<!-- 색인: … -->)을 고친다',
  },
  {
    name: '개요·규칙·홈 문서',
    match: (file) => /^docs\/(overview|rules)\.md$/.test(file) || /^docs\/content\/home(\.md$|\/)/.test(file),
    appendOnly: true,
    rule: '줄을 덧붙이기만 한다. 있던 줄을 고치거나 지우면 다른 세션과 부딪힌다',
  },
  {
    name: '콘텐츠 목록',
    match: (file) => file === 'src/content/home/contents.json',
    rule: '자기 콘텐츠 항목만 고친다 (콘텐츠별 병합 드라이버가 합치고 updated는 늦은 시각을 쓴다)',
  },
  {
    name: '휴대 게임기',
    match: (file) => file.startsWith('src/content/home/handheld/'),
    rule: '여러 세션이 함께 고치는 곳이다. 작게 나눠 끝나는 대로 반영하고, 부딪히면 task:sync로 푼다',
  },
  {
    name: '값 파일',
    match: isEditorValueFile,
    rule: '사용자가 편집기로 고쳐 바로 반영하는 파일이다 (M22). 세션은 새 칸을 더할 때만 고친다',
  },
];

export const hotspotOf = (file) => HOTSPOTS.find((spot) => spot.match(file)) ?? null;

/**
 * check 알림 줄. files: 이 브랜치가 바꾼 파일, removedLines(file): 그 파일에서 지우거나 고친 줄 수,
 * others: 진행 중인 다른 브랜치 [{ branch, files }]
 */
export function hotspotNotes({ files, removedLines = () => 0, others = [] }) {
  const notes = [];
  const touched = new Map();
  for (const file of files) {
    const spot = hotspotOf(file);
    if (spot) touched.set(spot, [...(touched.get(spot) ?? []), file]);
  }
  for (const [spot, list] of touched) {
    const edited = spot.appendOnly ? list.filter((file) => removedLines(file) > 0) : [];
    const sharing = others.filter((other) => other.files.some((file) => spot.match(file))).map((other) => other.branch);
    let line = `핫스팟(${spot.name}): ${list.join(', ')}. ${spot.rule}`;
    if (edited.length > 0) line += `. 덧붙이기만이 아니라 있던 줄을 고쳤습니다: ${edited.join(', ')}`;
    if (sharing.length > 0) line += `. 같은 곳을 고치는 진행 중 작업: ${sharing.join(', ')} (끝나는 대로 반영하고, 늦게 반영하는 쪽이 task:sync로 푼다)`;
    notes.push(line);
  }
  return notes;
}

/** 기록에서 자주 부딪힌 파일 [[파일, 횟수]] (많은 순). conflicts.log 줄: `<시각> <브랜치> sync <파일> …` */
export function conflictRanking({ conflictsLog = '' }) {
  const counts = new Map();
  const add = (file) => counts.set(file, (counts.get(file) ?? 0) + 1);
  for (const line of conflictsLog.split('\n')) {
    const words = line.trim().split(/\s+/);
    if (words[2] === 'sync') words.slice(3).forEach(add);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** task:report에 붙일 줄: 자주 부딪힌 파일과 핫스팟 여부 */
export function rankingLines(dir, { top = 10 } = {}) {
  let conflictsLog = '';
  try {
    conflictsLog = readFileSync(join(dir, 'conflicts.log'), 'utf8');
  } catch {
    // 기록 없음
  }
  const ranking = conflictRanking({ conflictsLog }).slice(0, top);
  if (ranking.length === 0) return [];
  return ['자주 부딪힌 파일 (sync 충돌):', ...ranking.map(([file, count]) => `  ${String(count).padStart(3)}회  ${file}${hotspotOf(file) ? `  [핫스팟: ${hotspotOf(file).name}]` : ''}`)];
}
