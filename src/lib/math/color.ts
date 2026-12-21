/** 색을 적은 공간. `linear`는 빛을 더하고 곱하는 공간(작업 공간), `srgb`는 화면·색 고르기·hex 글의 공간 */
export type ColorSpace = 'linear' | 'srgb';

/** sRGB 한 채널 → 선형 (three `SRGBToLinear`와 같은 식) */
export const srgbToLinear = (c: number): number => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));

/** sRGB 16진 수(`0xff8800`) → 선형 r·g·b. three `new Color(hex)`의 r·g·b와 비트까지 같다 (메인 페이지 소품·공용 소품이 함께 쓴다) */
export const linearHex = (hex: number): [number, number, number] => [
  srgbToLinear(((hex >> 16) & 255) / 255),
  srgbToLinear(((hex >> 8) & 255) / 255),
  srgbToLinear((hex & 255) / 255),
];

/** 선형 한 채널 → sRGB (three `LinearToSRGB`와 같은 식) */
export const linearToSrgb = (c: number): number => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mod1 = (x: number) => ((x % 1) + 1) % 1;

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * 6 * (2 / 3 - t);
  return p;
}

/**
 * 색 하나 (docs/plans/webgpuPort.md 단계 2). `r`·`g`·`b`는 늘 선형 작업 공간 값이고, 들고 날 때 공간을 고른다.
 * 기본 공간은 three.js `Color`(색 관리 켬)와 같다: hex·CSS 글은 sRGB, `setRGB`·`setHSL`은 선형. 그래서 옮긴 콘텐츠의 색 값이 그대로 같은 색이 된다.
 * 셰이더 uniform에는 `toArray`로 선형 값을 넣는다. GPU와 DOM에 의존하지 않는다.
 */
export class Color {
  r = 1;
  g = 1;
  b = 1;

  /** hex 수(`0xff8800`), CSS 글(`'#ff8800'`, `'rgb(255, 136, 0)'`), 또는 선형 r·g·b */
  constructor(value?: number | string | Color, g?: number, b?: number) {
    if (value === undefined) return;
    if (g !== undefined && b !== undefined && typeof value === 'number') this.setRGB(value, g, b);
    else this.set(value);
  }

  set(value: number | string | Color): this {
    if (value instanceof Color) return this.copy(value);
    if (typeof value === 'number') return this.setHex(value);
    return this.setStyle(value);
  }

  copy(c: Color): this {
    this.r = c.r;
    this.g = c.g;
    this.b = c.b;
    return this;
  }

  clone(): Color {
    return new Color().copy(this);
  }

  equals(c: Color): boolean {
    return c.r === this.r && c.g === this.g && c.b === this.b;
  }

  setRGB(r: number, g: number, b: number, space: ColorSpace = 'linear'): this {
    this.r = space === 'srgb' ? srgbToLinear(r) : r;
    this.g = space === 'srgb' ? srgbToLinear(g) : g;
    this.b = space === 'srgb' ? srgbToLinear(b) : b;
    return this;
  }

  setScalar(v: number): this {
    this.r = this.g = this.b = v;
    return this;
  }

  setHex(hex: number, space: ColorSpace = 'srgb'): this {
    hex = Math.floor(hex);
    return this.setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, space);
  }

  /** `#rgb`·`#rrggbb`·`rgb(…)`·`rgba(…)` (알파는 버린다). 모르는 글이면 오류 */
  setStyle(style: string, space: ColorSpace = 'srgb'): this {
    const text = style.trim();
    const hex = /^#([0-9a-f]+)$/i.exec(text);
    if (hex) {
      const digits = hex[1];
      if (digits.length === 3) return this.setRGB(...([0, 1, 2].map((i) => parseInt(digits[i], 16) / 15) as [number, number, number]), space);
      if (digits.length === 6) return this.setHex(parseInt(digits, 16), space);
    }
    const rgb = /^rgba?\(\s*([\d.]+)(%?)\s*,\s*([\d.]+)(%?)\s*,\s*([\d.]+)(%?)\s*(?:,\s*[\d.]+\s*)?\)$/i.exec(text);
    if (rgb) {
      const channel = (v: string, percent: string) => clamp01(parseFloat(v) / (percent ? 100 : 255));
      return this.setRGB(channel(rgb[1], rgb[2]), channel(rgb[3], rgb[4]), channel(rgb[5], rgb[6]), space);
    }
    throw new Error(`모르는 색 글: ${style}`);
  }

  /** 색상 h(0~1 한 바퀴)·채도 s·밝기 l. 기본은 선형 공간에서 (three와 같다) */
  setHSL(h: number, s: number, l: number, space: ColorSpace = 'linear'): this {
    h = mod1(h);
    s = clamp01(s);
    l = clamp01(l);
    if (s === 0) return this.setRGB(l, l, l, space);
    const p = l <= 0.5 ? l * (1 + s) : l + s - l * s;
    const q = 2 * l - p;
    return this.setRGB(hue2rgb(q, p, h + 1 / 3), hue2rgb(q, p, h), hue2rgb(q, p, h - 1 / 3), space);
  }

  getRGB(space: ColorSpace = 'linear'): [number, number, number] {
    if (space === 'linear') return [this.r, this.g, this.b];
    return [linearToSrgb(this.r), linearToSrgb(this.g), linearToSrgb(this.b)];
  }

  getHex(space: ColorSpace = 'srgb'): number {
    const [r, g, b] = this.getRGB(space);
    const byte = (c: number) => Math.round(Math.min(255, Math.max(0, c * 255)));
    return byte(r) * 65536 + byte(g) * 256 + byte(b);
  }

  getHexString(space: ColorSpace = 'srgb'): string {
    return this.getHex(space).toString(16).padStart(6, '0');
  }

  getHSL(space: ColorSpace = 'linear'): { h: number; s: number; l: number } {
    const [r, g, b] = this.getRGB(space);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (min + max) / 2;
    if (min === max) return { h: 0, s: 0, l };
    const delta = max - min;
    const s = l <= 0.5 ? delta / (max + min) : delta / (2 - max - min);
    let h: number;
    if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    return { h: h / 6, s, l };
  }

  offsetHSL(h: number, s: number, l: number): this {
    const hsl = this.getHSL();
    return this.setHSL(hsl.h + h, hsl.s + s, hsl.l + l);
  }

  add(c: Color): this {
    this.r += c.r;
    this.g += c.g;
    this.b += c.b;
    return this;
  }

  multiply(c: Color): this {
    this.r *= c.r;
    this.g *= c.g;
    this.b *= c.b;
    return this;
  }

  multiplyScalar(s: number): this {
    this.r *= s;
    this.g *= s;
    this.b *= s;
    return this;
  }

  lerp(c: Color, t: number): this {
    this.r += (c.r - this.r) * t;
    this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t;
    return this;
  }

  /** 선형 값을 `out[offset…]`에 (uniform·인스턴스 색) */
  toArray(): number[];
  toArray<T extends { [i: number]: number }>(out: T, offset?: number): T;
  toArray(out: { [i: number]: number } = [], offset = 0): { [i: number]: number } {
    out[offset] = this.r;
    out[offset + 1] = this.g;
    out[offset + 2] = this.b;
    return out;
  }

  toTuple(space: ColorSpace = 'linear'): readonly [number, number, number] {
    return this.getRGB(space);
  }
}
