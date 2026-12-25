import { FRAME_BUDGET_MS, FRAME_SLACK_MS } from './frameTrace';

/**
 * `?profile` 실시간 프레임 간격 그래프 (docs/lib/profiler.md "튄 프레임"). 최근 프레임마다 막대 하나, 높이가 그 프레임 간격이다.
 * 평균 숫자로는 안 보이는 튐을 눈으로 바로 보려고 더했다 (2026-12-14 사용자 요청: 시계열 프레임 그래프로 실시간 스파이크 여부를 본다).
 * 가는 가로줄은 60fps(16.7 ms)와 30fps(33.3 ms). 막대 색은 `barKind`가 고른다.
 */

/** 그래프에 그리는 프레임 수 (막대 하나가 CSS 1px) */
export const GRAPH_FRAMES = 260;
/** 그래프 높이(CSS px)와 꼭대기 값 (ms). 넘는 막대는 꼭대기에서 자른다. */
export const GRAPH_HEIGHT = 40;
export const GRAPH_MAX_MS = 1000 / 15;
const LINES_MS = [1000 / 60, 1000 / 30];

/** 막대 종류: `hitch`(튄 프레임, 빨강), `slow`(30fps를 못 맞춤, 노랑), `ok`(초록) */
export type BarKind = 'hitch' | 'slow' | 'ok';

export function barKind(intervalMs: number, hitchThresholdMs: number, budgetMs = FRAME_BUDGET_MS): BarKind {
  if (intervalMs >= hitchThresholdMs) return 'hitch';
  if (intervalMs > budgetMs + FRAME_SLACK_MS) return 'slow';
  return 'ok';
}

const COLORS: Record<BarKind, string> = { ok: '#6fbf73', slow: '#e0b040', hitch: '#ff5a5a' };

/** 그래프를 그리는 캔버스. 프레임 표시의 rAF마다 `draw`를 부른다 (막대 260개, 캔버스 2D). */
export class FrameGraph {
  readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly intervals = new Float64Array(GRAPH_FRAMES);
  private readonly scale: number;

  constructor(parent: HTMLElement) {
    this.scale = Math.min(2, window.devicePixelRatio || 1);
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'frame-counter-graph';
    this.canvas.width = Math.round(GRAPH_FRAMES * this.scale);
    this.canvas.height = Math.round(GRAPH_HEIGHT * this.scale);
    this.canvas.style.width = `${GRAPH_FRAMES}px`;
    this.canvas.style.height = `${GRAPH_HEIGHT}px`;
    this.context = this.canvas.getContext('2d');
    parent.append(this.canvas);
  }

  /** `fill`이 최근 간격을 채운다 (`Profiler.recentIntervals`) */
  draw(fill: (out: Float64Array) => number, hitchThresholdMs: number): void {
    const g = this.context;
    if (!g) return;
    const n = fill(this.intervals);
    const s = this.scale;
    const w = this.canvas.width;
    const h = this.canvas.height;
    g.clearRect(0, 0, w, h);
    const y = (ms: number) => h - Math.min(1, ms / GRAPH_MAX_MS) * h;
    // 오른쪽 끝이 가장 새 프레임
    const left = GRAPH_FRAMES - n;
    let kind: BarKind | null = null;
    for (let i = 0; i < n; i++) {
      const ms = this.intervals[i];
      if (!(ms > 0)) continue;
      const k = barKind(ms, hitchThresholdMs);
      if (k !== kind) {
        g.fillStyle = COLORS[k];
        kind = k;
      }
      const top = y(ms);
      g.fillRect((left + i) * s, top, s, h - top);
    }
    g.fillStyle = 'rgba(230, 230, 240, 0.45)';
    for (const ms of LINES_MS) g.fillRect(0, Math.round(y(ms)), w, Math.max(1, Math.round(s / 2)));
  }
}
