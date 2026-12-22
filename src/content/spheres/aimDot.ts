import type { RuntimeContext } from '../../runtime/content';

/** 포인터를 잠그면 커서가 숨으므로, 클릭하면 터질 자리(화면 가운데)를 작은 점으로 보인다. 잠금이 풀리면 커서가 보이니 숨긴다 */
export class AimDot {
  private readonly dot = document.createElement('div');
  private readonly refresh = () => {
    this.dot.hidden = document.pointerLockElement !== this.canvas;
  };
  private readonly canvas: HTMLCanvasElement;

  constructor(ctx: Pick<RuntimeContext, 'canvas'>) {
    this.canvas = ctx.canvas;
    this.dot.className = 'aim-dot';
    this.refresh();
    document.body.append(this.dot);
    document.addEventListener('pointerlockchange', this.refresh);
  }

  dispose(): void {
    document.removeEventListener('pointerlockchange', this.refresh);
    this.dot.remove();
  }
}
