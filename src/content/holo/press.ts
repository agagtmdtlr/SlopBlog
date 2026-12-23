import type { RuntimeContext } from '../../runtime/content';
import type { Tap } from '../../runtime/controls/pointerControls';

/** 누르고 있는 단추: 왼쪽 0, 오른쪽 2 */
export type PressButton = 0 | 2;

/**
 * 천을 누르는 조작 모듈 (docs/content/holo.md "손"): 포인터를 잠그지 않고, 누르고 있는 단추와 가리키는 자리(정규 장치 좌표)를 둔다.
 * 오른쪽 단추로 끌 수 있게 캔버스의 오른쪽 클릭 메뉴를 막는다. 두 번 누르기는 `takeDouble`로 한 번 알린다. 플레이 중일 때만 받는다.
 */
export class PressControls {
  private held: { id: number; button: PressButton } | null = null;
  private hover: Tap | null = null;
  private double = false;
  private readonly abort = new AbortController();

  constructor(private readonly ctx: Pick<RuntimeContext, 'canvas' | 'session'>) {
    const { canvas, session } = ctx;
    const signal = this.abort.signal;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if ((event.button !== 0 && event.button !== 2) || !session.playing || this.held) return;
        this.held = { id: event.pointerId, button: event.button };
        this.hover = place(canvas, event);
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          /* 잡지 못해도 캔버스 안에서는 끌 수 있다 */
        }
      },
      { signal },
    );
    canvas.addEventListener('pointermove', (event) => (this.hover = place(canvas, event)), { signal });
    const release = (event: PointerEvent) => {
      if (this.held?.id === event.pointerId) this.held = null;
    };
    canvas.addEventListener('pointerup', release, { signal });
    canvas.addEventListener('pointercancel', release, { signal });
    canvas.addEventListener('pointerleave', () => {
      if (!this.held) this.hover = null;
    }, { signal });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    canvas.addEventListener('dblclick', () => {
      if (session.playing) this.double = true;
    }, { signal });
  }

  /** 누르고 있는 단추와 가리키는 자리. 누르지 않았거나 멈췄으면 `null` */
  get press(): { button: PressButton; at: Tap } | null {
    if (!this.held || !this.hover || !this.ctx.session.playing) return null;
    return { button: this.held.button, at: this.hover };
  }

  /** 두 번 눌렀으면 한 번만 참 */
  takeDouble(): boolean {
    const double = this.double;
    this.double = false;
    return double;
  }

  /** 멈출 때: 누르던 것을 잊는다 */
  clear(): void {
    this.held = null;
    this.double = false;
  }

  dispose(): void {
    this.abort.abort();
  }
}

/** 포인터 이벤트가 난 자리를 정규 장치 좌표로 */
function place(canvas: HTMLCanvasElement, event: PointerEvent): Tap {
  const box = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) / box.width) * 2 - 1,
    y: 1 - ((event.clientY - box.top) / box.height) * 2,
  };
}
