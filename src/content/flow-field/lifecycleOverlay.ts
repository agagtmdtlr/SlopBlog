import { paintLifecycle, type FieldParticles } from '../../lib/particles';

/** 격자 한 줄의 칸 수: 16만 개면 400 × 400 */
const COLUMNS = 400;
/** 상태를 읽는 간격 (초). 버퍼 전체를 읽으므로 자주 읽지 않는다 */
const REFRESH_SECONDS = 0.25;

/**
 * 파티클 버퍼 생명주기 디버그 뷰 (docs/content/flowField.md). 버퍼의 칸 0~n을 격자로 펼쳐 칸마다 한 픽셀로 칠한다:
 * 초록 살아 있음(어릴수록 밝음), 노랑 곧 죽음, 빨강 비활성(상자 밖·태어나기 전). 화면 왼쪽 아래에 겹쳐 띄우는 HTML 캔버스다.
 */
export class LifecycleOverlay {
  private readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly legend = document.createElement('div');
  private visible = false;
  private elapsed = REFRESH_SECONDS;
  private busy = false;

  constructor(private readonly particles: FieldParticles) {
    const { root, canvas, legend } = this;
    root.style.cssText =
      'position:fixed;right:12px;top:56px;z-index:50;display:none;pointer-events:none;font:12px/1.4 monospace;color:#fff;background:rgb(0 0 0 / .6);padding:6px;border-radius:4px';
    canvas.style.cssText = 'display:block;width:240px;image-rendering:pixelated;background:#000';
    root.append(canvas, legend);
    document.body.append(root);
  }

  get on(): boolean {
    return this.visible;
  }

  set on(value: boolean) {
    this.visible = value;
    this.root.style.display = value ? 'block' : 'none';
    this.elapsed = REFRESH_SECONDS;
  }

  /** 프레임마다 부른다. 켜져 있을 때만 간격마다 상태를 읽어 다시 칠한다 */
  update(seconds: number): void {
    if (!this.visible || this.busy) return;
    this.elapsed += seconds;
    if (this.elapsed < REFRESH_SECONDS) return;
    this.elapsed = 0;
    this.busy = true;
    void this.particles
      .readState()
      .then((state) => {
        if (state) this.paint(state);
      })
      .finally(() => {
        this.busy = false;
      });
  }

  private paint(state: Float32Array): void {
    const count = this.particles.count;
    const rows = Math.ceil(count / COLUMNS);
    const { canvas } = this;
    if (canvas.width !== COLUMNS || canvas.height !== rows) {
      canvas.width = COLUMNS;
      canvas.height = rows;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    const image = context.createImageData(COLUMNS, rows);
    const { min, max } = this.particles.field;
    const counts = paintLifecycle(state, count, min, max, image.data);
    context.putImageData(image, 0, 0);
    const pct = (n: number) => ((100 * n) / count).toFixed(1);
    this.legend.innerHTML =
      `버퍼 0~${count - 1}, 칸 하나 = 파티클 하나<br>` +
      `<span style="color:#4f4">■ 살아 있음 ${counts.alive} (${pct(counts.alive)}%)</span><br>` +
      `<span style="color:#fd4">■ 곧 죽음 ${counts.dying}</span><br>` +
      `<span style="color:#f55">■ 비활성 ${counts.outside + counts.unborn} (상자 밖 ${counts.outside}, 미탄생 ${counts.unborn})</span>`;
  }

  dispose(): void {
    this.root.remove();
  }
}
