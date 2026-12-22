import type { RuntimeContext } from '../../runtime/content';
import type { Tap } from '../../runtime/controls/pointerControls';

/**
 * 건반을 누르고 있는 포인터들 (docs/content/keyboard.md "조작"). 마우스 왼쪽 단추, 펜, 손가락마다 하나씩 따로 센다.
 * 누르고 있는 동안 지금 가리키는 자리(정규 장치 좌표)를 두고, 떼면 지운다. 끌면 자리가 바뀌어 다른 건반으로 미끄러진다.
 * 브라우저가 누르기 안에서만 소리를 열어 주므로 누르는 순간 `onGesture`를 부른다.
 * 터치로 끌 때 페이지가 밀리거나 길게 눌러 메뉴가 뜨지 않게 캔버스의 `touch-action`을 끈다 (떠날 때 되돌린다).
 */
export class KeyPointers {
  private readonly active = new Map<number, Tap>();
  private readonly abort = new AbortController();
  private readonly touchAction: string;

  constructor(
    private readonly ctx: Pick<RuntimeContext, 'canvas' | 'session'>,
    onGesture: () => void,
  ) {
    const { canvas, session } = ctx;
    const signal = this.abort.signal;
    this.touchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    const end = (event: PointerEvent) => this.active.delete(event.pointerId);
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        onGesture();
        if (!session.playing) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        this.active.set(event.pointerId, place(canvas, event));
        try {
          canvas.setPointerCapture(event.pointerId);
        } catch {
          /* 잡지 못해도 캔버스 안에서는 끌 수 있다 */
        }
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (this.active.has(event.pointerId)) this.active.set(event.pointerId, place(canvas, event));
      },
      { signal },
    );
    canvas.addEventListener('pointerup', end, { signal });
    canvas.addEventListener('pointercancel', end, { signal });
    canvas.addEventListener('lostpointercapture', end, { signal });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    // 키 입력도 소리를 열 수 있는 순간이다
    window.addEventListener('keydown', onGesture, { signal });
  }

  /** 누르고 있는 포인터와 그 자리 */
  get pointers(): ReadonlyMap<number, Tap> {
    return this.active;
  }

  /** 모두 뗀다 (멈출 때) */
  clear(): void {
    this.active.clear();
  }

  dispose(): void {
    this.abort.abort();
    this.ctx.canvas.style.touchAction = this.touchAction;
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
