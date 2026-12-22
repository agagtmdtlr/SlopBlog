/**
 * 메인 페이지에 쓴 남의 저작물과 그 저작권 표시 (2026-12-04 사용자 요청). 오른쪽 아래 버튼(ⓒ)을 누르면 이 목록이 패널로 뜬다.
 * 외부 리소스(모델·그림·소리)를 더하면 여기에 한 줄을 더하고, 빼면 지운다. 표시 글은 라이선스가 요구하는 원문 그대로 둔다.
 */
export interface Credit {
  /** 저작물 이름 (원문) */
  readonly title: string;
  /** 저작물 주소 */
  readonly url: string;
  /** 만든 사람 */
  readonly author: string;
  /** 라이선스 이름과 주소. 허락받은 라이선스가 없는 저작물(상표·게임 그림)은 비우고 `rights`를 쓴다 */
  readonly license?: { readonly name: string; readonly url: string };
  /** 라이선스 없이 쓴 저작물의 권리 표시 (예: `© 2010 Nintendo`). 뒤에 "All rights reserved."가 붙는다 */
  readonly rights?: string;
  /** 이 블로그에서 쓴 곳 (리소스 이름) */
  readonly usedAs: string;
}

export const CREDITS: readonly Credit[] = [
  {
    title: 'Wired Earphones - Handsfree - Low Poly 3D',
    url: 'https://skfb.ly/oZwIZ',
    author: 'Ethereal Grace',
    license: { name: 'Creative Commons Attribution', url: 'http://creativecommons.org/licenses/by/4.0/' },
    usedAs: 'handheld/earphones',
  },
  {
    title: 'Sponza (Khronos glTF Sample Assets)',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Sponza',
    author: 'Frank Meinl, Crytek',
    license: { name: 'CRYENGINE Limited License Agreement', url: 'https://www.cryengine.com/ce-terms' },
    usedAs: 'sponza/model',
  },
  // 제목 카드 글꼴 (2026-12-13 사용자 요청, `titleCardStyle.ts`): 굵기를 굳히고 영문만 남겨 woff2로 바꿨다 (OFL이 허락하는 수정)
  {
    title: 'Fraunces',
    url: 'https://github.com/undercasetype/Fraunces',
    author: 'The Fraunces Project Authors',
    license: { name: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org' },
    usedAs: 'fonts/fraunces-soft-black',
  },
  {
    title: 'Caveat',
    url: 'https://github.com/googlefonts/caveat',
    author: 'The Caveat Project Authors',
    license: { name: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org' },
    usedAs: 'fonts/caveat-semibold',
  },
  // 책상 디스크 라벨 사진 (2026-12-10 사용자 요청, `handheld/look/discs.ts`)
  {
    title: 'Super Mario Galaxy 2 (Wii) disc label',
    url: 'https://i.pinimg.com/originals/b0/7e/6d/b07e6dabb90173e514ac5da070a9cca8.png',
    author: 'Nintendo',
    rights: '© 2010 Nintendo',
    usedAs: 'handheld/disc-galaxy2',
  },
  {
    title: 'Super Paper Mario (Wii) disc label',
    url: 'https://i.pinimg.com/originals/7b/4e/99/7b4e99a3ffc479ca49a434b076080ae2.png',
    author: 'Nintendo / Intelligent Systems',
    rights: '© 2007 Nintendo / Intelligent Systems',
    usedAs: 'handheld/disc-paper',
  },
  // 책상 디스크 케이스 표지 (2026-12-10 사용자 요청, `handheld/look/discs.ts`). 그림은 Super Mario Wiki의 표지 모음에서 가져왔다
  {
    title: 'Super Mario Galaxy 2 (Wii) North American box art',
    url: 'https://www.mariowiki.com/File:Smg2boxart.png',
    author: 'Nintendo',
    rights: '© 2010 Nintendo',
    usedAs: 'handheld/case-galaxy2',
  },
  {
    title: 'Super Paper Mario (Wii) North American box art',
    url: 'https://www.mariowiki.com/File:SuperPaperMarioBoxart.jpg',
    author: 'Nintendo / Intelligent Systems',
    rights: '© 2007 Nintendo / Intelligent Systems',
    usedAs: 'handheld/case-paper',
  },
  {
    title: 'Super Mario Galaxy (Wii) North American box art',
    url: 'https://www.mariowiki.com/File:Super_Mario_Galaxy_NA_Box_Art.jpg',
    author: 'Nintendo',
    rights: '© 2007 Nintendo',
    usedAs: 'handheld/case-galaxy',
  },
  {
    title: 'New Super Mario Bros. Wii North American box art',
    url: 'https://www.mariowiki.com/File:NSMBW_NA_Box_Art.jpg',
    author: 'Nintendo',
    rights: '© 2009 Nintendo',
    usedAs: 'handheld/case-nsmbw',
  },
  // 책상 잡지 표지 사진 (2026-12-10 사용자 요청, `handheld/look/magazine.ts`)
  {
    title: 'RETRO Videogame Magazine, Issue #3 cover (Hyper Light Drifter)',
    url: 'https://i.pinimg.com/736x/62/07/b4/6207b432f97f6c432e0498b281388d04.jpg',
    author: 'RETRO Magazine',
    rights: '© RETRO Magazine (readretro.com); Hyper Light Drifter © Heart Machine',
    usedAs: 'handheld/magazine-cover',
  },
  // 스피커로 트는 배경 음악 (2026-12-13 사용자 요청, `music.ts`). CC0라 표시 의무는 없지만 출처를 남긴다
  {
    title: 'Chill lofi inspired',
    url: 'https://opengameart.org/content/chill-lofi-inspired',
    author: 'omfgdude',
    license: { name: 'CC0 1.0 Universal', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    usedAs: 'handheld/lofi',
  },
];

function link(text: string, href: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

/**
 * 저작권 한 줄: "<이름>" (<주소>) by <만든 사람> is licensed under <라이선스> (<주소>).
 * 라이선스가 없으면: "<이름>" (<주소>) <권리 표시>. All rights reserved. Trademarks belong to their owners.
 */
function creditItem(credit: Credit): HTMLLIElement {
  const item = document.createElement('li');
  item.append('"', link(credit.title, credit.url));
  if (credit.license) item.append(`" by ${credit.author} is licensed under `, link(credit.license.name, credit.license.url), '.');
  else item.append(`" ${credit.rights ?? `© ${credit.author}`}. All rights reserved. Trademarks belong to their owners.`);
  return item;
}

export interface CreditsControl {
  /** 붙일 요소 (패널, 버튼). 보기가 바뀌며 화면을 비우면 다시 붙인다 */
  readonly nodes: readonly HTMLElement[];
  dispose(): void;
}

/**
 * 오른쪽 아래 저작권 버튼과 패널을 만든다. 버튼을 다시 누르거나, 패널 밖을 누르거나, Esc를 누르면 닫는다.
 */
export function createCredits(): CreditsControl {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'home-credits-button';
  button.textContent = '©';
  button.title = 'Credits';
  button.setAttribute('aria-label', 'Credits');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'home-credits');

  const panel = document.createElement('section');
  panel.id = 'home-credits';
  panel.className = 'home-credits';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Credits');
  const heading = document.createElement('h2');
  heading.textContent = 'Credits';
  const list = document.createElement('ul');
  list.append(...CREDITS.map(creditItem));
  panel.append(heading, list);

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  const onClick = () => setOpen(button.getAttribute('aria-expanded') !== 'true');
  const onPointerDown = (event: PointerEvent) => {
    if (panel.hidden) return;
    const target = event.target as Node | null;
    if (target && (panel.contains(target) || button.contains(target))) return;
    setOpen(false);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || panel.hidden) return;
    setOpen(false);
    button.focus({ preventScroll: true });
  };
  button.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKey);

  return {
    nodes: [panel, button],
    dispose() {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
      panel.remove();
      button.remove();
    },
  };
}
