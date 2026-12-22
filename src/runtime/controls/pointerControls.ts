import type { RuntimeContext } from '../content';

/** 화면에서 누른 자리 (정규 장치 좌표: 왼쪽 아래 -1, 오른쪽 위 +1) */
export interface Tap {
  x: number;
  y: number;
}

/** 한 프레임의 포인터 조작 */
export interface PointerFrame {
  /** 왼쪽 단추로 끈 양 (CSS 픽셀) */
  dragX: number;
  dragY: number;
  /** 바퀴를 굴린 양 (100이 한 칸쯤, +가 아래) */
  wheel: number;
  /** 끌지 않고 눌렀다 뗀 자리 (포인터가 잠겨 있으면 누르는 순간의 화면 가운데). 없으면 `null` */
  tap: Tap | null;
}

/** 이보다 많이 움직이면 누르기가 아니라 끌기다 (CSS 픽셀) */
const TAP_SLOP = 5;

/**
 * 포인터를 잠그지 않고 끌기·바퀴·누르기를 모으는 조작 모듈 (docs/engine/input.md). 물체를 돌려 보고 누르는 콘텐츠가 쓴다.
 * 플레이 중일 때만 받고, `read()`가 읽으면서 비운다.
 * 다른 모듈이 포인터를 잠갔으면(`WalkFlyControls`) 커서가 없으니 누르는 순간 화면 가운데를 누른 것으로 친다.
 */
export class PointerControls {
  private frame: PointerFrame = { dragX: 0, dragY: 0, wheel: 0, tap: null };
  private active: { id: number; x: number; y: number; moved: number } | null = null;
  private hover: Tap | null = null;
  private readonly abort = new AbortController();

  constructor(private readonly ctx: Pick<RuntimeContext, 'canvas' | 'session'>) {
    const { canvas, session } = ctx;
    const signal = this.abort.signal;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0 || !session.playing) return;
        if (document.pointerLockElement === canvas) {
          this.frame.tap = { x: 0, y: 0 };
          return;
        }
        this.active = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
        // 캔버스 밖으로 끌어도 이어 받는다. 이미 사라진 포인터면 던지므로 넘긴다.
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
        this.hover = place(canvas, event);
        const active = this.active;
        if (active?.id !== event.pointerId) return;
        const dx = event.clientX - active.x;
        const dy = event.clientY - active.y;
        active.x = event.clientX;
        active.y = event.clientY;
        active.moved += Math.abs(dx) + Math.abs(dy);
        if (active.moved <= TAP_SLOP) return;
        this.frame.dragX += dx;
        this.frame.dragY += dy;
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (event) => {
        const active = this.active;
        if (active?.id !== event.pointerId) return;
        this.active = null;
        if (active.moved > TAP_SLOP || !session.playing) return;
        this.frame.tap = place(canvas, event);
      },
      { signal },
    );
    canvas.addEventListener('pointerleave', () => (this.hover = null), { signal });
    canvas.addEventListener('pointercancel', () => (this.active = null), { signal });
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (session.playing) this.frame.wheel += event.deltaY * (event.deltaMode === 1 ? 33 : 1);
      },
      { signal, passive: false },
    );
  }

  /** 포인터가 지금 가리키는 자리 (잠겨 있으면 화면 가운데). 캔버스 밖이거나 아직 움직인 적이 없으면 `null` */
  get position(): Tap | null {
    return document.pointerLockElement === this.ctx.canvas ? { x: 0, y: 0 } : this.hover;
  }

  /** 이번 프레임의 조작. 읽으면 비운다 */
  read(): PointerFrame {
    const frame = this.frame;
    this.frame = { dragX: 0, dragY: 0, wheel: 0, tap: null };
    return frame;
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
