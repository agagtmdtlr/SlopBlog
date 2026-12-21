/**
 * 페이지 묶음: 편집기 셰이더·소리 탭의 페이지 목록에서 함께 접는 페이지들 (docs/tools/editor/panel.md "패널 배치", 2026-12-21 계획서 2단계).
 * 콘텐츠가 `defineTuning`의 `options.sections`로 밝힌다. 페이지 정의는 건드리지 않는다 (공용 후처리 페이지처럼 함수가 만든 페이지도 묶는다).
 * 밝히지 않은 페이지는 맨 뒤 "기타"에 모인다. 묶음이 하나도 없으면 목록은 머리 없이 한 묶음이다.
 */

/** 묶음 하나: 이름과 든 페이지 id (차례는 페이지 순서를 따른다) */
export interface PageSection {
  readonly name: string;
  readonly pages: readonly string[];
}

/** 묶음에 들지 않은 페이지가 모이는 묶음 이름 */
export const OTHER_SECTION = '기타';

/** 묶음 목록의 잘못: 모르는 페이지, 두 묶음에 든 페이지, 같은 이름, 빈 이름 */
export function sectionProblems(pageIds: readonly string[], sections: readonly PageSection[]): string[] {
  const problems: string[] = [];
  const known = new Set(pageIds);
  const seen = new Map<string, string>();
  const names = new Set<string>();
  for (const section of sections) {
    if (!section.name.trim()) problems.push('이름 없는 묶음');
    else if (names.has(section.name)) problems.push(`묶음 이름이 겹친다: ${section.name}`);
    names.add(section.name);
    for (const id of section.pages) {
      if (!known.has(id)) problems.push(`${section.name}: 모르는 페이지 ${id}`);
      else if (seen.has(id)) problems.push(`${id}: ${seen.get(id)}과 ${section.name} 두 묶음에 들었다`);
      else seen.set(id, section.name);
    }
  }
  return problems;
}

/** 보일 페이지(`ids`, 이 차례)를 묶음으로 나눈다. 빈 묶음은 빼고, 묶음 밖 페이지는 맨 뒤 "기타". 묶음이 없으면 이름 없는 한 묶음 */
export function groupPages(ids: readonly string[], sections: readonly PageSection[]): { name: string; ids: string[] }[] {
  if (sections.length === 0) return ids.length > 0 ? [{ name: '', ids: [...ids] }] : [];
  const placed = new Set<string>();
  const groups: { name: string; ids: string[] }[] = [];
  for (const section of sections) {
    const members = new Set(section.pages);
    const inside = ids.filter((id) => members.has(id) && !placed.has(id));
    for (const id of inside) placed.add(id);
    if (inside.length > 0) groups.push({ name: section.name, ids: inside });
  }
  const rest = ids.filter((id) => !placed.has(id));
  if (rest.length > 0) groups.push({ name: OTHER_SECTION, ids: rest });
  return groups;
}

/** 페이지가 든 묶음 이름 (없으면 "기타") */
export const sectionOf = (id: string, sections: readonly PageSection[]): string =>
  sections.find((section) => section.pages.includes(id))?.name ?? OTHER_SECTION;
