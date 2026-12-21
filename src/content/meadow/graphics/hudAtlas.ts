import { formatTimecode, type HudText } from '../objects/camcorder';

/** 글자 아틀라스 크기와 칸 (캔버스 픽셀, 왼쪽 위 원점 `[x, y, 폭, 높이]`). 칸의 가로세로 비는 화면 칸(`hudTextRects`)과 같다. */
export const ATLAS_SIZE = [512, 128] as const;
const ATLAS_SLOTS: Record<HudText, readonly [number, number, number, number]> = {
  timecode: [0, 0, 320, 64],
  rec: [320, 0, 160, 64],
  raw: [0, 64, 148, 64],
  hd: [160, 64, 128, 64],
  '4k': [288, 64, 128, 64],
};
/** 셰이더의 글자 칸 순서 */
export const TEXT_ORDER: readonly HudText[] = ['timecode', 'rec', 'raw', 'hd', '4k'];

/** 글자 칸의 아틀라스 자리 (u0, v0, u1, v1: 왼쪽 아래 원점, 셰이더 차례) */
export const ATLAS_RECTS: readonly (readonly [number, number, number, number])[] = TEXT_ORDER.map((name) => {
  const [x, y, w, h] = ATLAS_SLOTS[name];
  const [aw, ah] = ATLAS_SIZE;
  return [x / aw, 1 - (y + h) / ah, (x + w) / aw, 1 - y / ah] as const;
});

/**
 * 캠코더 HUD 글자 아틀라스 (두 그리기 길이 함께 쓴다, docs/content/meadow.md "두 그리기 길"). 녹화 시간·REC·4K·HD·RAW를 캔버스 2D에 써 두고,
 * 녹화 시간이 바뀔 때(초마다)만 다시 쓴다. 다시 쓰면 `version`이 오른다 (그리는 쪽이 텍스처를 다시 올린다). DOM이 필요하다.
 */
export class HudAtlas {
  readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;
  private timecode = '';
  version = 0;

  constructor() {
    [this.canvas.width, this.canvas.height] = ATLAS_SIZE;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('캠코더 글자 캔버스를 만들 수 없다');
    this.context = context;
    this.drawStaticText();
    this.drawTimecode(formatTimecode(0));
  }

  /** 녹화 시간(초)의 글자로. 바뀌었으면 `true` */
  update(recordTime: number): boolean {
    const timecode = formatTimecode(recordTime);
    if (timecode === this.timecode) return false;
    this.drawTimecode(timecode);
    return true;
  }

  private textStyle(size: number): void {
    const c = this.context;
    c.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#ffffff';
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0, 0, 0, 0.55)';
    c.shadowBlur = 5;
    c.shadowOffsetX = 1.5;
    c.shadowOffsetY = 1.5;
  }

  private drawStaticText(): void {
    const c = this.context;
    const slot = (name: HudText) => ATLAS_SLOTS[name];
    this.textStyle(46);
    c.textAlign = 'left';
    const [rx, ry, , rh] = slot('rec');
    c.fillText('REC', rx + 6, ry + rh / 2 + 2);

    this.textStyle(38);
    c.textAlign = 'right';
    for (const name of ['hd', '4k'] as const) {
      const [x, y, w, h] = slot(name);
      c.fillText(name.toUpperCase(), x + w - 6, y + h / 2 + 2);
    }
    // RAW는 테를 두른 칸
    const [x, y, w, h] = slot('raw');
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(x + 6, y + 8, w - 12, h - 16, 6);
    c.stroke();
    this.textStyle(34);
    c.textAlign = 'center';
    c.fillText('RAW', x + w / 2, y + h / 2 + 2);
    this.version++;
  }

  private drawTimecode(timecode: string): void {
    const c = this.context;
    const [x, y, w, h] = ATLAS_SLOTS.timecode;
    c.clearRect(x, y, w, h);
    this.textStyle(46);
    c.textAlign = 'center';
    // 숫자를 고정 칸에 하나씩 써서 초가 바뀌어도 글자가 옆으로 흔들리지 않는다.
    let left = x + 6;
    for (const ch of timecode) {
      const advance = ch === ':' ? 16 : 32;
      c.fillText(ch, left + advance / 2, y + h / 2 + 2);
      left += advance;
    }
    this.timecode = timecode;
    this.version++;
  }
}
