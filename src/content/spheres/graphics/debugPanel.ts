import { FRAME_WINDOW_SECONDS, debugControls, profiler } from '../../../lib/profiler';
import type { CullStats } from './cullView';

/** 패널에 보일 줄 하나의 재료 */
export interface DebugSource {
  spheres: CullStats;
  shapes: CullStats;
  /** 메시 모양별 (이름, 그린 수, 전체 수) */
  perShape: readonly { name: string; drawn: number; total: number }[];
  culling: boolean;
}

/** 글을 고치는 간격 (ms). 공용 프레임 측정기가 수치를 내는 간격과 같다. */
const REFRESH_MS = FRAME_WINDOW_SECONDS * 1000;
/** 공용 디버그 패널에 적는 줄 이름 */
const NOTE = 'CULL';

/**
 * 구체 들판의 디버그 보기 (docs/content/spheres.md). 따로 패널을 띄우지 않고 공용 디버그 패널(`lib/profiler`, docs/lib/profiler/debugPanel.md "디버그 패널")에
 * 전체 인스턴스 중 컬링을 지나 그리기에 든 수를 층·모양별로 적고(`CULL` 묶음), `scene` 줄에 컬링 단추를 올린다.
 * FPS·프레임 시간은 공용 패널 첫 줄이 보인다. `C` 키로도 컬링을 켜고 끈다. 패널을 접거나 `?profile=0`이면 글은 보이지 않는다.
 */
export class SpheresDebug {
  private lastRefresh = -Infinity;
  private readonly button: { dispose(): void };
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.repeat) return;
    if (event.code === 'KeyC') this.setCulling(!this.read().culling);
  };

  constructor(
    private readonly read: () => DebugSource,
    private readonly setCulling: (on: boolean) => void,
  ) {
    profiler.describe(NOTE, '화면 밖 물체를 빼고 그리는 컬링의 결과입니다. 줄마다 그린 수 / 전체 수와 비율이고, cells는 격자 칸이 화면 안(in), 걸침(partial), 밖(out)인 수입니다.');
    this.button = debugControls.toggle('culling', () => this.read().culling, (on) => this.setCulling(on));
    window.addEventListener('keydown', this.onKey);
  }

  /** 프레임마다 부른다. 간격마다 그린 수로 패널 줄을 고친다 (패널이 없으면 아무것도 하지 않는다). */
  frame(): void {
    if (!profiler.enabled) return;
    const now = performance.now();
    if (now - this.lastRefresh < REFRESH_MS) return;
    this.lastRefresh = now;
    profiler.note(NOTE, formatPanel(this.read()));
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.button.dispose();
    profiler.note(NOTE, null);
  }
}

const number = (n: number) => n.toLocaleString('en-US');
const percent = (part: number, whole: number) => (whole > 0 ? ((part / whole) * 100).toFixed(1) : '0.0') + '%';
const pad = (text: string, width: number) => text.padStart(width);

/** 패널 글 (여러 줄). GPU·DOM 없이 만든다. */
export function formatPanel(source: DebugSource): string {
  const { spheres, shapes } = source;
  const drawn = spheres.visible + shapes.visible;
  const total = spheres.total + shapes.total;
  const row = (name: string, d: number, t: number) => `${name.padEnd(11)}${pad(number(d), 8)} / ${pad(number(t), 8)}  ${pad(percent(d, t), 6)}`;
  return [
    `culling ${source.culling ? 'ON ' : 'OFF'}  ${(spheres.milliseconds + shapes.milliseconds).toFixed(2)} ms  [C]`,
    row('all', drawn, total),
    row('sphere', spheres.visible, spheres.total),
    ...source.perShape.map((shape) => row(shape.name, shape.drawn, shape.total)),
    `cells  in ${number(spheres.cellsInside + shapes.cellsInside)}  partial ${number(spheres.cellsPartial + shapes.cellsPartial)}  out ${number(spheres.cellsOutside + shapes.cellsOutside)}`,
  ].join('\n');
}
