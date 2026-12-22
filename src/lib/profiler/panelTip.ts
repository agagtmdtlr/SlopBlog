/**
 * 디버그 패널의 설명 풍선 (docs/lib/profiler/debugPanel.md "설명 풍선"). 패널 안에서 `data-help`가 있는 요소에 마우스를 올리거나
 * 키보드로 옮겨 가면 뜨고, 손가락 기기에서는 누르면 뜬다. 패널은 안에서 구르며 넘친 것을 자르므로 풍선은 패널 밖(`host`)에 둔다.
 */

/** 손가락으로 눌렀을 때 풍선을 띄워 두는 시간 (ms) */
const TOUCH_SHOW_MS = 6000;
/** 풍선과 패널·화면 가장자리 사이 (CSS px) */
const GAP = 6;
/** 패널 옆에 풍선을 둘 가장 좁은 폭 (CSS px, `style.css` `.profile-tip`의 폭) */
const TIP_WIDTH = 240;

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * 풍선 자리. 패널 오른쪽에 자리가 있으면 그 줄 옆에, 없으면(휴대폰) 줄 아래에, 아래도 모자라면 줄 위에 둔다. 화면 밖으로 나가지 않는다.
 */
export function tipPosition(row: Box, panelRight: number, tip: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const clampTop = (top: number) => Math.max(GAP, Math.min(top, view.height - tip.height - GAP));
  if (panelRight + GAP + tip.width + GAP <= view.width) return { left: panelRight + GAP, top: clampTop(row.top) };
  const left = Math.max(GAP, Math.min(row.left, view.width - tip.width - GAP));
  const below = row.bottom + GAP;
  return { left, top: below + tip.height + GAP <= view.height ? below : clampTop(row.top - GAP - tip.height) };
}

/** `panel`의 `data-help` 요소에 풍선을 단다 */
export function attachTips(panel: HTMLElement, host: HTMLElement): void {
  const tip = document.createElement('div');
  tip.className = 'profile-tip';
  tip.setAttribute('role', 'tooltip');
  tip.style.width = `${TIP_WIDTH}px`;
  tip.hidden = true;
  host.append(tip);
  let shown: HTMLElement | null = null;
  let timer = 0;
  let touching = false;

  const hide = () => {
    shown = null;
    tip.hidden = true;
    window.clearTimeout(timer);
  };
  const show = (target: HTMLElement) => {
    window.clearTimeout(timer);
    shown = target;
    tip.textContent = target.dataset.help ?? '';
    tip.hidden = false;
    const { left, top } = tipPosition(target.getBoundingClientRect(), panel.getBoundingClientRect().right, { width: tip.offsetWidth, height: tip.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };
  const targetOf = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>('[data-help]') : null);

  panel.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const target = targetOf(event);
    if (!target) hide();
    else if (target !== shown) show(target);
  });
  panel.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') hide();
  });
  // 손가락: 끌어서 굴린 것이 아니라 누른 것(`click`)만 본다. 패널 밖을 누르면 닫는다
  window.addEventListener('pointerdown', (event) => {
    touching = event.pointerType === 'touch';
    if (touching && shown && !(event.target instanceof Node && panel.contains(event.target))) hide();
  }, { capture: true, passive: true });
  panel.addEventListener('click', (event) => {
    if (!touching) return;
    const target = targetOf(event);
    if (!target || target === shown) {
      hide();
      return;
    }
    show(target);
    timer = window.setTimeout(hide, TOUCH_SHOW_MS);
  });
  panel.addEventListener('focusin', (event) => {
    const target = targetOf(event);
    if (target?.matches(':focus-visible')) show(target);
  });
  panel.addEventListener('focusout', hide);
  panel.addEventListener('scroll', hide, { passive: true });
}
