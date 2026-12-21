import { CanvasTexture, Color, Group, Mesh, PlaneGeometry, BoxGeometry } from 'three';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { pbrSlotted as createPbr, type PbrMaterial } from './pbr';
import { HOME_LIGHTS } from './materials';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { wearFor, type WearKind } from './wear';
import { canvasTexture } from './canvasTexture';
import { newCanvas } from '../../canvasArt';

/**
 * 게임기 옆 책상에 놓인 옛 게임 잡지 (2026-11-30 사용자 요청). 화면 가장자리에 걸쳐 일부만 보이는 소품이다.
 * 표지는 캔버스로 그린 이 블로그만의 그림이다: 블로그 제목 마스트헤드, 무지개 띠, 블로그 콘텐츠(행성·뱀·체스·집·텔레비전)를 닮은 픽셀 그림,
 * 노란 별 딱지, 아래 기사 띠. 기사 글은 읽히지 않는 막대로 그린다.
 * 그 위에 실제 잡지 표지 사진(리소스 `handheld/magazine-cover`, RETRO 3호)을 덧칠한다 (2026-12-10 사용자 요청).
 * 사진은 남의 저작물이라 `src/content/home/credits.ts`에 저작권 표시를 둔다. 불러오기 전과 못 불러왔을 때는 그린 표지가 보인다.
 * 표지와 종이 묶음은 공용 PBR 재질이다 (2026-11-30 사용자 요청): 표지는 표지 그림을 바탕 그림(`map`)으로 입힌 광택 코팅지(거칠기 `coverRoughness`)라
 * 창빛과 노을 방이 비치고, 옆면은 종이 무늬(`SURFACE_KINDS.paper`)다. 게임기 그림자는 위에 깐 그림자 판이 받는다.
 */
export const MAGAZINE = {
  /** 크기 (몸체 너비 9cm 기준, A4에 가까운 21 × 28cm) */
  width: 2.33,
  height: 3.1,
  thickness: 0.03,
  // 책상(바닥) 위 자리는 배치 파일 `layout.json`의 `magazine` (`deskObjects.ts`가 놓는다)
  /** 광택 코팅 표지의 거칠기 */
  coverRoughness: 0.3,
  /** 인쇄면 요철 높이 (미터, 굵은 글자·그림 자리가 살짝 도드라진다) */
  coverBump: 0.00004,
  /** 종이 옆면 색 (sRGB) */
  pageColor: 0xe9e1d2,
} as const;

/** 픽셀 그림: 글자마다 팔레트 색, '.'은 빈칸 */
type Sprite = { readonly rows: readonly string[]; readonly palette: Readonly<Record<string, string>> };

const SPRITES: Record<string, Sprite> = {
  // 이 블로그의 캐릭터: 구체 몸과 두 다리
  hero: {
    rows: [
      '...wwwww...',
      '..wyyyyyw..',
      '.wyyyyyyyw.',
      'wyykyyykyyw',
      'wyykyyykyyw',
      'wyyyyyyyyyw',
      'wyyrryrryyw',
      '.wyyrrryyw.',
      '..wyyyyyw..',
      '...wwwww...',
      '...w...w...',
      '..ww...ww..',
    ],
    palette: { w: '#20140e', y: '#ffd23a', k: '#20140e', r: '#e8463a' },
  },
  planet: {
    rows: [
      '.....pppp.....',
      '...pppppppp...',
      '..ppqpppppppo.',
      '.ppqqppppppoo.',
      'oooooooooooo..',
      '.pppppppppp...',
      'ooooooooooo...',
      '..pppppppp....',
      '...pppppp.....',
    ],
    palette: { p: '#c78bff', q: '#f0d2ff', o: '#ffb347' },
  },
  snake: {
    rows: [
      '..........gg.',
      '.........gggg',
      '.........gkgg',
      '..gggg...gggg',
      '.gg..gg..gg..',
      'gg....gggg...',
      'g......gg....',
      '.....r.......',
      '....rrr......',
    ],
    palette: { g: '#3fd16a', k: '#102010', r: '#ff3b5c' },
  },
  knight: {
    rows: [
      '...kk....',
      '..kwwkk..',
      '.kwwwwwk.',
      'kwkwwwwk.',
      'kwwwwwwk.',
      '.kkkwwwk.',
      '...kwwwk.',
      '..kwwwwk.',
      '.kwwwwwwk',
      '.kkkkkkkk',
    ],
    palette: { k: '#1a1a22', w: '#f4f0e6' },
  },
  house: {
    rows: [
      '.....rr.....',
      '....rrrr....',
      '...rrrrrr...',
      '..rrrrrrrr..',
      '.rrrrrrrrrr.',
      '..wwwwwwww..',
      '..wbbwwbbw..',
      '..wbbwwbbw..',
      '..wwwddwww..',
      '..wwwddwww..',
    ],
    palette: { r: '#e2552f', w: '#fff1d6', b: '#5ac8ff', d: '#7a4a2a' },
  },
  tv: {
    rows: [
      '...k...k...',
      '....k.k....',
      'kkkkkkkkkkk',
      'kssssssssdk',
      'ksssssssskk',
      'kssssssssdk',
      'ksssssssskk',
      'kkkkkkkkkkk',
      '.k.......k.',
    ],
    palette: { k: '#151518', s: '#8fe3ff', d: '#ff5a3c' },
  },
  heart: {
    rows: ['.rr.rr.', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'],
    palette: { r: '#ff4f7b' },
  },
  tile: {
    rows: ['oooooo', 'okkkko', 'oookko', 'okkkoo', 'okkkko', 'oooooo'],
    palette: { o: '#f2b179', k: '#fff8ea' },
  },
};

function drawSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, x: number, y: number, cell: number, shadow = true): void {
  sprite.rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      const color = sprite.palette[ch];
      if (!color) return;
      if (shadow) {
        ctx.fillStyle = 'rgba(0, 0, 30, 0.35)';
        ctx.fillRect(x + (i + 0.35) * cell, y + (j + 0.35) * cell, cell, cell);
      }
      ctx.fillStyle = color;
      ctx.fillRect(x + i * cell, y + j * cell, cell + 0.5, cell + 0.5);
    });
  });
}

/** 읽히지 않는 기사 글: 굵기가 조금씩 다른 막대 줄 */
function textBars(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, lines: number, size: number, color: string, align: 'left' | 'right' = 'left'): void {
  ctx.fillStyle = color;
  for (let line = 0; line < lines; line++) {
    const length = width * (line === 0 ? 1 : 0.62 + ((line * 37) % 30) / 100);
    const left = align === 'left' ? x : x + width - length;
    let cursor = left;
    let word = line * 3;
    while (cursor < left + length - size) {
      const w = Math.min(size * (1.2 + ((word * 53) % 25) / 10), left + length - cursor);
      ctx.fillRect(cursor, y + line * size * 1.5, w, size);
      cursor += w + size * 0.45;
      word++;
    }
  }
}

function starburst(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const rr = i % 2 ? r * 0.86 : r;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** 표지 그림 (3 : 4) */
export function drawMagazineCover(title: string): HTMLCanvasElement {
  const W = 768;
  const H = Math.round((W * MAGAZINE.height) / MAGAZINE.width);
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 바탕: 짙은 파랑, 아래는 하늘색
  const back = ctx.createLinearGradient(0, 0, 0, H);
  back.addColorStop(0, '#1e3f9e');
  back.addColorStop(0.62, '#2259c4');
  back.addColorStop(0.63, '#2f8fe0');
  back.addColorStop(1, '#45aef0');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, W, H);

  // 무지개 띠 (표지를 가로지른다)
  const bands = ['#e8322a', '#f28a1e', '#f6d02c', '#3fbf4a', '#2fb5e8'];
  bands.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, H * 0.36 + i * 14, W, 9);
  });

  // 마스트헤드: 블로그 제목을 굵은 흰 글자로 두 줄
  const words = title.toUpperCase().split(/\s+/).filter(Boolean);
  const first = words[0] ?? 'GAME';
  const rest = words.slice(1).join(' ') || 'BLOG';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  const fitText = (text: string, y: number, maxWidth: number, size: number) => {
    ctx.font = `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    const scale = Math.min(1, maxWidth / ctx.measureText(text).width);
    ctx.save();
    ctx.translate(40, y);
    ctx.scale(scale * 1.02, 1);
    ctx.fillStyle = 'rgba(0, 0, 40, 0.35)';
    ctx.fillText(text, 6, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  fitText(first.toLowerCase(), H * 0.15, W * 0.68, 190);
  fitText(rest, H * 0.29, W * 0.86, 170);
  // 마스트헤드 위 한 줄과 오른쪽 위 작은 화면 그림
  textBars(ctx, 300, 24, 420, 1, 14, 'rgba(255,255,255,0.75)');
  ctx.fillStyle = '#c9d8a0';
  ctx.fillRect(W - 210, 56, 170, 140);
  ctx.strokeStyle = '#f4f0e6';
  ctx.lineWidth = 6;
  ctx.strokeRect(W - 210, 56, 170, 140);
  drawSprite(ctx, SPRITES.snake, W - 192, 92, 9, false);

  // 왼쪽 위 무지개 모서리 띠
  ctx.save();
  ctx.translate(0, 0);
  ctx.rotate(-Math.PI / 4);
  bands.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(-120, 40 + i * 12, 240, 12);
  });
  ctx.restore();

  // 오른쪽 기사 제목 (막대)
  textBars(ctx, W - 330, H * 0.27, 290, 2, 22, '#ffffff', 'right');
  textBars(ctx, W - 330, H * 0.27 + 72, 290, 2, 9, 'rgba(255,255,255,0.8)', 'right');

  // 가운데 큰 그림: 블로그 캐릭터와 콘텐츠를 닮은 픽셀 그림들
  drawSprite(ctx, SPRITES.hero, W * 0.3, H * 0.42, 26);
  drawSprite(ctx, SPRITES.planet, 60, H * 0.43, 12);
  drawSprite(ctx, SPRITES.knight, W - 170, H * 0.44, 13);
  drawSprite(ctx, SPRITES.house, 70, H * 0.58, 11);
  drawSprite(ctx, SPRITES.tv, W - 220, H * 0.62, 12);
  drawSprite(ctx, SPRITES.heart, W * 0.22, H * 0.66, 9);
  drawSprite(ctx, SPRITES.tile, W * 0.7, H * 0.56, 10);

  // 노란 별 딱지
  starburst(ctx, W * 0.74, H * 0.33, 96, '#ffd21f');
  ctx.save();
  ctx.translate(W * 0.74, H * 0.33);
  ctx.rotate(-0.18);
  textBars(ctx, -66, -40, 132, 3, 22, '#e2231a');
  ctx.restore();

  // 아래 큰 기사 제목: 비스듬한 흰 막대와 숫자 원
  ctx.save();
  ctx.translate(60, H * 0.78);
  ctx.rotate(-0.2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(110, -40, 470, 54);
  ctx.fillRect(110, 26, 300, 54);
  textBars(ctx, 110, 98, 360, 3, 11, 'rgba(255,255,255,0.85)');
  ctx.beginPath();
  ctx.arc(40, 0, 62, 0, Math.PI * 2);
  ctx.fillStyle = '#1e3f9e';
  ctx.fill();
  textBars(ctx, 6, -24, 68, 3, 14, '#ffffff');
  ctx.restore();

  // 맨 아래 기사 띠: 흰 바탕에 세 칸
  const stripY = H * 0.885;
  ctx.fillStyle = '#f7f4ec';
  ctx.fillRect(0, stripY, W, H - stripY);
  ctx.fillStyle = '#2259c4';
  ctx.fillRect(0, stripY, W, 6);
  drawSprite(ctx, SPRITES.tile, 18, stripY + 22, 13, false);
  for (let i = 0; i < 3; i++) {
    const x = 120 + i * 215;
    textBars(ctx, x, stripY + 22, 190, 2, 17, '#16245a');
    textBars(ctx, x, stripY + 80, 180, 2, 8, '#3a3a44');
    if (i) {
      ctx.fillStyle = '#2259c4';
      ctx.fillRect(x - 14, stripY + 18, 3, H - stripY - 36);
    }
  }

  return canvas;
}

/**
 * 표지 캔버스를 사진으로 다시 칠한다 (텍스처는 그대로 두고 `needsUpdate`만 켠다). 비율이 다르면 가운데를 기준으로 꽉 채워 자른다.
 * R2는 다른 출처라 `crossOrigin`이 있어야 캔버스에 그릴 수 있다 (docs/rules.md "리소스").
 */
function paintCoverPhoto(texture: CanvasTexture): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = assetUrl('handheld/magazine-cover');
  return image
    .decode()
    .then(() => {
      const canvas = texture.image as HTMLCanvasElement;
      const g = canvas.getContext('2d')!;
      const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      g.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      texture.needsUpdate = true;
    })
    .catch((error: unknown) => {
      console.warn('잡지 표지 사진을 불러오지 못했다', error);
    });
}

export interface DeskMagazine {
  readonly group: Group;
  /** 표지 사진을 다 칠했을 때 (못 불러와도 풀린다). 부르는 쪽이 다시 그린다 */
  readonly loaded: Promise<void>;
  /** 재질 슬롯: 표지(그림은 그대로), 종이 옆면 */
  readonly slots: DeskSlots;
}

/** 책상 위 잡지: 얇은 종이 묶음, 표지, 표지 위 그림자 판. 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다. */
export function createDeskMagazine(title: string): DeskMagazine {
  const group = new Group();
  group.name = 'magazine';

  const pbr = (options: { color?: number; map?: CanvasTexture; roughness?: number; surface?: number; bump?: number; wear?: WearKind }): PbrMaterial => {
    const c = new Color(options.color ?? 0xffffff);
    return createPbr({
      baseColor: [c.r, c.g, c.b],
      roughness: options.roughness ?? 0.5,
      lights: HOME_LIGHTS,
      surface: options.surface,
      wear: wearFor(options.surface, options.wear),
      metersPerUnit: 0.09,
      map: options.map,
      mapBump: options.bump,
    });
  };

  const pages = new Mesh(
    new BoxGeometry(MAGAZINE.width, MAGAZINE.height, MAGAZINE.thickness),
    pbr({ color: MAGAZINE.pageColor, surface: SURFACE_KINDS.paper }),
  );
  pages.position.z = MAGAZINE.thickness / 2;
  group.add(pages);

  const texture = canvasTexture(drawMagazineCover(title), { anisotropy: 8 });
  const loaded = paintCoverPhoto(texture);
  const cover = new Mesh(
    new PlaneGeometry(MAGAZINE.width, MAGAZINE.height),
    pbr({ map: texture, roughness: MAGAZINE.coverRoughness, bump: MAGAZINE.coverBump, wear: 'plasticGlossy' }),
  );
  cover.position.z = MAGAZINE.thickness + 0.0005;
  group.add(cover);

  const slots: DeskSlots = {
    magazineCover: deskSlot('magazineCover', cover.material),
    magazinePages: deskSlot('magazinePages', pages.material),
  };
  return { group, loaded, slots };
}
