import { describe, expect, it, vi } from 'vitest';
import { BEZEL, BODY, DPAD, FACE_BUTTONS, MODEL_SCALE, PILLS, SCREEN, dpadDirection, toModel } from './layout';
import { LCD_INK, LCD_TEXEL, lcdBackground, paintLcd } from './lcdPaint';
import { HOME_TUNING, withoutPost, withoutRetro } from './tuning';
import { watchToneMapping } from './graphics/toneMapping';
import { PBR_TONE, PBR_TONE_CONTRAST, TONE_MAPPINGS } from '../../../lib/shading';
import { DESK_LAYOUT } from './deskLayout';
import LAYOUT_DATA from './layout.json';
import { DESK_EDGES } from './graphics/studentDesk';
import { ROOM, WINDOW } from './graphics/windowLight';
import { SOCKET, circle, cross, dedupe, handheldSockets, stadium, type Point } from '../../../lib/handheld/sockets';

// 소품의 모양과 서로 닿는지는 떠 둔 자리(`layoutSample.json`)로 본다. 실제 자리는 사용자가 편집기로 옮겨 바로 반영하는 값이라
// 어떻게 놓아도 배포를 막지 않는다 (`layoutFile.test.ts`가 파일 꼴만 본다, docs/lib/sceneObjects.md "테스트와 실제 자리")
vi.mock('./layout.json', () => import('./layoutSample.json'));

describe('게임기 파츠 배치', () => {
  it('그림 좌표를 가운데 원점, y 위 모델 좌표로 옮긴다', () => {
    expect(toModel(0, 0)).toEqual([-BODY.width / 2, BODY.height / 2]);
    expect(toModel(BODY.width / 2, BODY.height / 2)).toEqual([0, 0]);
  });

  it('액정 창은 화면 테두리 안에, 버튼은 몸체 안에 있다', () => {
    expect(SCREEN.x).toBeGreaterThan(BEZEL.x);
    expect(SCREEN.x + SCREEN.width).toBeLessThan(BEZEL.x + BEZEL.width);
    expect(SCREEN.y + SCREEN.height).toBeLessThan(BEZEL.y + BEZEL.height);
    expect(SCREEN.width / SCREEN.height).toBeCloseTo(160 / 144);
    for (const at of [FACE_BUTTONS.a, FACE_BUTTONS.b, PILLS.select, PILLS.start, DPAD]) {
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(BODY.width);
      expect(at.y).toBeGreaterThan(BEZEL.y + BEZEL.height);
      expect(at.y).toBeLessThan(BODY.height);
    }
  });

  it('눌린 버튼도 몸체 위로 조금 나와 있다', () => {
    expect(FACE_BUTTONS.pressedLift).toBeGreaterThan(0);
    expect(FACE_BUTTONS.pressedLift).toBeLessThan(FACE_BUTTONS.lift);
    expect(PILLS.pressedLift).toBeGreaterThan(0);
    expect(PILLS.pressedLift).toBeLessThan(PILLS.lift);
  });

  it('십자 버튼은 더 벗어난 축의 팔을 고른다', () => {
    expect(dpadDirection(8, 1)).toBe('right');
    expect(dpadDirection(-8, 2)).toBe('left');
    expect(dpadDirection(1, 9)).toBe('up');
    expect(dpadDirection(-2, -9)).toBe('down');
  });
});

describe('액정 텍스처', () => {
  it('어두운 픽셀 칸은 잉크색, 격자 줄은 바탕색으로 남는다', () => {
    const width = 3;
    const height = 2;
    const background = lcdBackground(width, height);
    const out = new Uint8ClampedArray(background.length);
    const mask = [0, 1, 0, 0, 0, 0];
    paintLcd(mask, width, height, background, out);
    const w = width * LCD_TEXEL;
    const at = (u: number, v: number) => Array.from(out.slice((v * w + u) * 4, (v * w + u) * 4 + 3));
    expect(at(LCD_TEXEL + 1, 1)).toEqual([...LCD_INK]);
    expect(at(LCD_TEXEL, 1)).toEqual(Array.from(background.slice((1 * w + LCD_TEXEL) * 4, (1 * w + LCD_TEXEL) * 4 + 3)));
    // 빈 픽셀 칸은 바탕 그대로, 어두운 픽셀의 오른쪽 아래 이웃은 그림자로 어두워진다.
    expect(at(1, 1)).toEqual(Array.from(background.slice((1 * w + 1) * 4, (1 * w + 1) * 4 + 3)));
    const shadowIndex = ((LCD_TEXEL + 1) * w + LCD_TEXEL * 2 + 1) * 4;
    expect(out[shadowIndex]).toBeLessThan(background[shadowIndex]);
  });
});

describe('책상 위 옛 키보드', () => {
  it('키는 키 배열 안에 겹치지 않게 놓인다', async () => {
    const { KEY_AREA, keyboardLayout } = await import('./graphics/deskKeyboard');
    const keys = keyboardLayout();
    expect(keys.length).toBe(101);
    for (const key of keys) {
      expect(key.x).toBeGreaterThanOrEqual(0);
      expect(key.y).toBeGreaterThanOrEqual(0);
      expect(key.x + key.w).toBeLessThanOrEqual(KEY_AREA.width + 1e-9);
      expect(key.y + key.h).toBeLessThanOrEqual(KEY_AREA.depth + 1e-9);
    }
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i];
        const b = keys[j];
        const overlap = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
        expect(overlap, `${a.legend.join(' ')} / ${b.legend.join(' ')}`).toBe(false);
      }
    }
  });

  it('키캡은 윗 케이스 위로 나오고, 끝까지 눌러도 키 밑 판에 닿지 않는다', async () => {
    const { KEYBOARD } = await import('./graphics/deskKeyboard');
    const plateTop = -0.012 + 0.014;
    const capTop = -0.012 + KEYBOARD.capRest + KEYBOARD.capHeight * KEYBOARD.unit;
    const rimTop = KEYBOARD.topCase.height - KEYBOARD.topCase.sink;
    expect(-0.012 + KEYBOARD.capRest - KEYBOARD.press.travel).toBeGreaterThan(plateTop);
    expect(capTop - KEYBOARD.press.travel).toBeGreaterThan(rimTop);
  });
});

describe('책상 위 볼 마우스', () => {
  it('버튼 판은 몸체 윤곽 안, 곡면 위에 있고 옆면이 파인 버튼 자리 밑까지 내려온다', async () => {
    const { MOUSE, buttonGeometry, outlineRadius, surfaceHeight } = await import('./graphics/deskMouse');
    const { rim, lift, skirt, recess, bevel, dish } = MOUSE.buttons;
    expect(skirt).toBeGreaterThan(lift);
    for (const side of [-1, 1] as const) {
      const position = buttonGeometry(side).getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        expect(outlineRadius(x, y)).toBeLessThanOrEqual(rim + 1e-6);
        expect(Math.sign(x)).toBe(side);
        // 윗면은 파지 않은 곡면 위 lift 아래, 둥근 둘레·손가락 홈만큼 내려와도 파인 바닥 위다. 옆면 밑은 파인 바닥 근처까지
        expect(z).toBeLessThanOrEqual(surfaceHeight(x, y) + lift + 1e-6);
        expect(z).toBeGreaterThan(surfaceHeight(x, y) + lift - bevel - dish.depth - skirt - 1e-6);
        expect(z).toBeGreaterThan(surfaceHeight(x, y) - recess - skirt);
      }
    }
  });

  it('버튼 윗면은 위를 보고, 둘레는 둥글게 내려가며 손가락 자리가 오목하다', async () => {
    const { MOUSE, buttonGeometry, buttonEdgeDistance, buttonTopHeight, surfaceHeight } = await import('./graphics/deskMouse');
    const { bevel, lift, dish } = MOUSE.buttons;
    for (const side of [-1, 1] as const) {
      const geometry = buttonGeometry(side, 16, 22);
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      // 윗면 격자 점 (17 × 23개) 가운데 둘레에서 떨어진 것
      for (let i = 0; i < 17 * 23; i++) {
        const x = Math.abs(position.getX(i));
        if (buttonEdgeDistance(x, position.getY(i)) > bevel) expect(normal.getZ(i)).toBeGreaterThan(0.5);
      }
    }
    // 둘레에서는 bevel만큼 내려가고, 홈 가운데는 그 둘레 곡면보다 낮다
    const y = 0.3;
    expect(buttonTopHeight(MOUSE.buttons.gap, y)).toBeCloseTo(surfaceHeight(MOUSE.buttons.gap, y) + lift - bevel, 4);
    expect(buttonTopHeight(dish.x, dish.y)).toBeCloseTo(surfaceHeight(dish.x, dish.y) + lift - dish.depth, 4);
  });

  it('끝까지 누른 버튼 앞 끝도 파인 버튼 자리 바닥 위에 있다', async () => {
    const { MOUSE, buttonFront, buttonTopHeight, surfaceHeight } = await import('./graphics/deskMouse');
    const { recess, start } = MOUSE.buttons;
    // 경첩이라 앞 끝에서 가장 많이 (많아야 travel) 내려간다
    for (const x of [0.02, 0.1, 0.2]) {
      const y = buttonFront(x);
      expect(buttonTopHeight(x, y) - MOUSE.press.travel).toBeGreaterThan(surfaceHeight(x, y, true));
    }
    expect(surfaceHeight(0.1, start + 0.2, true)).toBeCloseTo(surfaceHeight(0.1, start + 0.2) - recess, 3);
  });

  it('윤곽 고리는 윤곽 몫이 맞고, 손바닥 쪽이 넓고 쥐는 자리에 허리가 들어간다', async () => {
    const { MOUSE, halfWidthAt, outlinePoint, outlineRadius } = await import('./graphics/deskMouse');
    for (const s of [0.5, 0.86, 0.97, 1]) {
      for (let k = 0; k < 24; k++) {
        const [x, y] = outlinePoint((k / 24) * Math.PI * 2 + 0.1, s);
        expect(outlineRadius(x, y)).toBeCloseTo(s, 4);
      }
    }
    const { waist } = MOUSE.grip;
    expect(halfWidthAt(-0.4)).toBeGreaterThan(halfWidthAt(0.4));
    expect(halfWidthAt(waist)).toBeLessThan(halfWidthAt(waist - 0.45));
    expect(halfWidthAt(waist)).toBeLessThan(halfWidthAt(waist + 0.45));
  });

  it('위·아래 껍데기 이음선은 옆 벽 안에서 안으로 파인 홈이다', async () => {
    const { MOUSE, bodyWallProfile } = await import('./graphics/deskMouse');
    const profile = bodyWallProfile();
    const { seam } = MOUSE;
    for (let i = 1; i < profile.length; i++) expect(profile[i][1]).toBeGreaterThan(profile[i - 1][1]);
    expect(seam.height).toBeGreaterThan(MOUSE.base.height + 0.03);
    expect(seam.height + seam.width).toBeLessThan(MOUSE.wall);
    const groove = profile.filter(([s]) => s === seam.groove);
    expect(groove).toHaveLength(2);
    expect(seam.groove).toBeLessThan(seam.lower);
    expect(profile[profile.length - 1]).toEqual([1, MOUSE.wall]);
  });

  it('선은 몸체 안에서 고무 꼭지로 나오고, 꼭지는 선보다 굵다', async () => {
    const { MOUSE, bootProfile, cablePoints, outlineRadius, surfaceHeight } = await import('./graphics/deskMouse');
    const { radius, exitHeight, boot } = MOUSE.cable;
    const [first] = cablePoints();
    expect(outlineRadius(first.x, first.y)).toBeLessThan(1);
    expect(first.z).toBe(exitHeight);
    expect(exitHeight + boot.rootRadius).toBeLessThan(surfaceHeight(0, first.y));
    expect(exitHeight - boot.rootRadius).toBeGreaterThan(MOUSE.base.height);
    const profile = bootProfile();
    for (let i = 1; i < profile.length; i++) expect(profile[i][0]).toBeGreaterThan(profile[i - 1][0]);
    for (const [, r] of profile.slice(0, -1)) {
      expect(r).toBeGreaterThan(radius);
      expect(r).toBeLessThanOrEqual(boot.rootRadius);
    }
    // 꼭지 끝은 선 굵기로 이어진다
    expect(profile[profile.length - 1][1]).toBe(radius);
    // 꼭지가 몸체 밖으로 나온다
    expect(outlineRadius(0, first.y + boot.length)).toBeGreaterThan(1);
  });

  it('끌어 옮긴 자리는 사분면마다 다른 타원 범위 안으로 잘린다', async () => {
    const { MOUSE, clampSlide } = await import('./graphics/deskMouse');
    const { left, right, front, back } = MOUSE.slide;
    expect(clampSlide(0.1, -0.05)).toEqual([0.1, -0.05]);
    expect(clampSlide(-5, 0)[0]).toBeCloseTo(-left, 6);
    expect(clampSlide(5, 0)[0]).toBeCloseTo(right, 6);
    expect(clampSlide(0, -5)[1]).toBeCloseTo(-front, 6);
    expect(clampSlide(0, 5)[1]).toBeCloseTo(back, 6);
    const [x, y] = clampSlide(3, 3);
    expect(Math.hypot(x / right, y / back)).toBeCloseTo(1, 6);
    expect(Math.atan2(y, x)).toBeCloseTo(Math.PI / 4, 6);
  });

  it('끌 때 선은 꼭지 쪽이 마우스를 따라가고 책상 뒤 끝은 제자리다', async () => {
    const { MOUSE, cablePoints, clampSlide, outlineRadius } = await import('./graphics/deskMouse');
    const rest = cablePoints();
    const moved = cablePoints(-0.5, 0.3);
    expect(MOUSE.cableFollow).toHaveLength(rest.length);
    expect(moved[0].x - rest[0].x).toBeCloseTo(-0.5, 6);
    expect(moved[3].y - rest[3].y).toBeCloseTo(0.3, 6);
    expect(moved[moved.length - 1].distanceTo(rest[rest.length - 1])).toBe(0);
    for (let i = 1; i < MOUSE.cableFollow.length; i++) expect(MOUSE.cableFollow[i]).toBeLessThanOrEqual(MOUSE.cableFollow[i - 1]);
    // 어디까지 끌어도 꼭지 밖의 선이 마우스 몸체 밑으로 들어가지 않는다
    const { CatmullRomCurve3 } = await import('three');
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const [sx, sy] = clampSlide(Math.cos(a) * 9, Math.sin(a) * 9);
      const curve = new CatmullRomCurve3(cablePoints(sx, sy));
      for (const p of curve.getSpacedPoints(200)) {
        if (p.y - sy < MOUSE.halfLength + MOUSE.cable.boot.length) continue;
        expect(outlineRadius(p.x - sx, p.y - sy), `slide ${sx.toFixed(2)} ${sy.toFixed(2)} at ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).toBeGreaterThan(1.02);
      }
    }
  });

  it('끌어 옮기는 범위: 어디까지 끌어도 키보드·물컵·포스트잇·명함꽂이·본체에 닿지 않고 장패드 위다', async () => {
    const { MOUSE, clampSlide, outlinePoint, outlineRadius } = await import('./graphics/deskMouse');
    const { keyboardSize } = await import('./graphics/deskKeyboard');
    const { GLASS } = await import('./graphics/deskGlass');
    const { stickyPadLayers } = await import('./graphics/deskStickyPads');
    const { businessCardFootprint } = await import('./graphics/deskBusinessCard');
    const { COMPUTER } = await import('./graphics/deskComputer');
    const { DESK_MAT } = await import('./graphics/deskMat');
    const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    /** 소품 제 좌표 → 책상 판 좌표 */
    const toDesk = (id: string, x: number, y: number) => {
      const [ox, oy, turn, scale] = spotOf(id);
      return { x: ox + (Math.cos(turn) * x - Math.sin(turn) * y) * scale, y: oy + (Math.sin(turn) * x + Math.cos(turn) * y) * scale };
    };
    /** 책상 판 좌표 → 소품 제 좌표 (크기를 뺀다) */
    const toLocal = (id: string, x: number, y: number) => {
      const [ox, oy, turn, scale] = spotOf(id);
      const dx = (x - ox) / scale;
      const dy = (y - oy) / scale;
      return { x: Math.cos(turn) * dx + Math.sin(turn) * dy, y: -Math.sin(turn) * dx + Math.cos(turn) * dy };
    };
    const inPolygon = (p: { x: number; y: number }, poly: { x: number; y: number }[]) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    };
    const margin = 0.03;
    const keyboard = keyboardSize();
    // 다른 소품의 바닥 둘레 (책상 판 좌표)
    const grow = (corners: { x: number; y: number }[]) => {
      const cx = corners.reduce((sum, p) => sum + p.x, 0) / corners.length;
      const cy = corners.reduce((sum, p) => sum + p.y, 0) / corners.length;
      return corners.map((p) => {
        const d = Math.hypot(p.x - cx, p.y - cy);
        return { x: p.x + ((p.x - cx) / d) * margin, y: p.y + ((p.y - cy) / d) * margin };
      });
    };
    const others: [string, { x: number; y: number }[]][] = [
      ['keyboard', grow([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => toDesk('keyboard', (u * keyboard.width) / 2, v * keyboard.depth)))],
      ['computer', grow([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([u, v]) => toDesk('computer', (u * COMPUTER.width) / 2, v * COMPUTER.depth)))],
      ['businessCard', grow(businessCardFootprint().map((p) => toDesk('businessCard', p.x, p.y)))],
      ...stickyPadLayers().map((layer, i): [string, { x: number; y: number }[]] => [`stickyPads ${i}`, grow(layer.corners.map((p) => toDesk('stickyPads', p.x, p.y)))]),
    ];
    const [gx, gy, , gscale] = spotOf('glass');
    const glassRadius = GLASS.topRadius * gscale + margin;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const [sx, sy] = clampSlide(Math.cos(a) * 9, Math.sin(a) * 9);
      const outline: { x: number; y: number }[] = [];
      for (let j = 0; j < 48; j++) {
        const [x, y] = outlinePoint((j / 48) * Math.PI * 2, 1);
        outline.push(toDesk('mouse', x + sx, y + sy));
      }
      const where = `slide ${sx.toFixed(2)} ${sy.toFixed(2)}`;
      for (const p of outline) {
        expect(Math.hypot(p.x - gx, p.y - gy), `glass ${where}`).toBeGreaterThan(glassRadius);
        for (const [name, poly] of others) expect(inPolygon(p, poly), `${name} ${where}`).toBe(false);
        // 장패드 위에 남는다
        const m = toLocal('deskMat', p.x, p.y);
        expect(Math.abs(m.x) < DESK_MAT.width / 2 && Math.abs(m.y) < DESK_MAT.depth / 2, `mat ${where}`).toBe(true);
      }
      // 다른 소품 귀퉁이가 마우스 윤곽 안으로 들어오지도 않는다
      for (const [name, poly] of others)
        for (const p of poly) {
          const m = toLocal('mouse', p.x, p.y);
          expect(outlineRadius(m.x - sx, m.y - sy), `${name} corner ${where}`).toBeGreaterThan(1);
        }
    }
    expect(MOUSE.slide.left).toBeGreaterThan(MOUSE.slide.right);
  });

  it('손때는 손바닥·손가락 끝·쥐는 허리에만 있고, 그 자리는 누렇고 반들거린다', async () => {
    const { MOUSE, grimeAt, grimePixels, halfWidthAt } = await import('./graphics/deskMouse');
    const { palm, fingers, grip } = MOUSE.grime;
    expect(grimeAt(0, palm.y)).toBeCloseTo(palm.amount, 2);
    expect(grimeAt(fingers.x, fingers.y)).toBeCloseTo(fingers.amount, 2);
    expect(grimeAt(halfWidthAt(grip.y), grip.y)).toBeCloseTo(grip.amount, 2);
    // 앞 끝 가운데 홈과 뒤 끝 모서리는 거의 깨끗하다
    expect(grimeAt(0, MOUSE.halfLength)).toBeLessThan(0.05);
    expect(grimeAt(0.25, -MOUSE.halfLength)).toBeLessThan(0.15);

    const { width, height, color, roughness } = grimePixels();
    expect(color).toHaveLength(width * height * 4);
    const texel = (x: number, y: number) => {
      const i = Math.floor((x / (2.4 * MOUSE.halfWidth) + 0.5) * width);
      const j = Math.floor((y / (2.2 * MOUSE.halfLength) + 0.5) * height);
      return (j * width + i) * 4;
    };
    const dirty = texel(0, palm.y);
    const clean = texel(0, MOUSE.halfLength * 0.98);
    // 손바닥은 파랑이 빨강보다 더 줄어 누렇고, 거칠기는 줄어든다
    expect(color[clean] - color[dirty]).toBeLessThan(color[clean + 2] - color[dirty + 2]);
    expect(color[dirty + 2]).toBeLessThan(color[clean + 2]);
    expect(roughness[dirty + 1]).toBeLessThan(roughness[clean + 1]);
    expect(roughness[clean + 1]).toBeGreaterThan(245);
    expect(roughness[dirty + 2]).toBe(0);
  });
});

describe('책상 위 커피 머그잔', () => {
  it('바깥 벽은 바깥, 안 벽은 안을 보고 손잡이는 벽 밖으로 나오며 커피 면은 입술 아래다', async () => {
    const { MUG, mugBodyGeometry } = await import('./graphics/deskMug');
    const geometry = mugBodyGeometry();
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    let outward = 0;
    let inward = 0;
    let handleReach = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const r = Math.hypot(x, y);
      if (r > MUG.radius + 0.01) handleReach = Math.max(handleReach, x);
      // 손잡이 반대쪽 벽 가운데 높이에서 노멀의 바깥쪽 몫을 모은다
      if (z < 0.3 || z > 0.8 || x > 0) continue;
      const out = (x * normal.getX(i) + y * normal.getY(i)) / r;
      if (r > MUG.radius - 0.02) outward += out;
      else if (r < MUG.radius - MUG.wall + 0.01) inward += out;
    }
    expect(outward).toBeGreaterThan(0);
    expect(inward).toBeLessThan(0);
    expect(handleReach).toBeGreaterThan(MUG.radius + MUG.handle.radius / 2);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.max.z).toBeCloseTo(MUG.height, 2);
    expect(MUG.height * MUG.fill).toBeLessThan(MUG.height - MUG.wall);
    expect(MUG.height * MUG.fill).toBeGreaterThan(MUG.base);
  });

  it('바깥 벽은 높이대로 유약 그림에 깔리고 안쪽은 크림색 띠, 옆면 문구는 손잡이를 비켜 벽 가운데쯤에 있다', async () => {
    const { GLAZE, MUG, glazeV } = await import('./graphics/deskMug');
    expect(glazeV(0, false)).toBe(0);
    expect(glazeV(MUG.height, false)).toBeCloseTo(GLAZE.outerTop);
    expect(glazeV(MUG.height / 2, false)).toBeLessThan(glazeV(MUG.height * 0.9, false));
    expect(glazeV(MUG.height / 2, true)).toBeGreaterThan(GLAZE.creamFrom);
    expect(GLAZE.outerTop).toBeLessThan(GLAZE.creamFrom);
    // 손잡이는 둘레 u 0.25에 붙는다: 문구 가운데는 그 둘레에서 충분히 떨어져 있다
    const fromHandle = Math.abs(((MUG.print.u - 0.25 + 1.5) % 1) - 0.5);
    expect(fromHandle).toBeGreaterThan(0.15);
    expect(MUG.print.z).toBeGreaterThan(0.25);
    expect(MUG.print.z).toBeLessThan(0.75);
  });

  it('옆면 문구는 두 줄로 쌓인 굵은 글자 덩어리로, 바깥 벽 안에 들고 손잡이에 닿지 않는다', async () => {
    const { GLAZE, MUG, glazeV, printLayout } = await import('./graphics/deskMug');
    const { glyphs, width, height } = printLayout();
    expect(glyphs.map((g) => g.char).join('')).toBe(MUG.print.lines.join(''));
    // 줄마다 바탕선이 하나, 아랫줄이 아래에 있고 글자끼리 겹치지 않는다
    const baselines = [...new Set(glyphs.map((g) => g.baseline))];
    expect(baselines).toHaveLength(MUG.print.lines.length);
    expect(baselines[1]).toBeGreaterThan(baselines[0] + MUG.print.xHeight);
    for (let i = 1; i < glyphs.length; i++) {
      if (glyphs[i].baseline === glyphs[i - 1].baseline) {
        expect(glyphs[i].x).toBeGreaterThan(glyphs[i - 1].x + glyphs[i - 1].width);
      }
    }
    // 덩어리는 바깥 벽(유약 그림 아래 outerTop 몫) 안에 든다
    const outerPx = GLAZE.outerTop * GLAZE.height;
    const center = glazeV(MUG.height * MUG.print.z, false) * GLAZE.height;
    expect(center + height / 2).toBeLessThan(outerPx);
    expect(center - height / 2).toBeGreaterThan(0);
    // 크게 찍되 손잡이(둘레 u 0.25) 쪽 끝은 손잡이에서 떨어져 있다
    expect(height).toBeGreaterThan(outerPx * 0.6);
    const half = width / 2 / GLAZE.width;
    expect(half).toBeLessThan(0.17);
    expect(0.25 - (MUG.print.u + half)).toBeGreaterThan(0.05);
  });
});

describe('책상 위 물컵의 얼음', () => {
  it('얼음 조각은 물낯을 뚫고 떠 있고, 컵 안 벽 안에 들며 바닥에 닿지 않는다', async () => {
    const { GLASS, ICE, iceGeometry, waterLevel } = await import('./graphics/deskGlass');
    const level = waterLevel();
    const inner = (z: number) => GLASS.bottomRadius + ((GLASS.topRadius - GLASS.bottomRadius) * z) / GLASS.height - GLASS.wall;
    const geometry = iceGeometry();
    const position = geometry.attributes.position;
    const count = position.count / ICE.cubes.length;
    expect(Number.isInteger(count)).toBe(true);
    for (let c = 0; c < ICE.cubes.length; c++) {
      let low = Infinity;
      let high = -Infinity;
      for (let i = c * count; i < (c + 1) * count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        low = Math.min(low, z);
        high = Math.max(high, z);
        // 출렁여 컵 축을 돌아도 반지름은 같고, 오르내림만큼 안 벽에서 띄운다
        expect(Math.hypot(x, y)).toBeLessThan(inner(z - ICE.bob.height) - 0.004);
      }
      expect(low).toBeLessThan(level - ICE.bob.height);
      expect(high).toBeGreaterThan(level + ICE.bob.height);
      expect(low).toBeGreaterThan(GLASS.base + 0.02);
      // 대부분은 물에 잠긴다
      expect(level - low).toBeGreaterThan(high - level);
      expect(high).toBeLessThan(GLASS.height);
    }
  });

  it('조각끼리 겹치지 않는다 (가로로 가장 먼 꼭짓점까지의 원이 서로 떨어져 있다)', async () => {
    const { ICE, iceGeometry } = await import('./graphics/deskGlass');
    const position = iceGeometry().attributes.position;
    const count = position.count / ICE.cubes.length;
    const reach = ICE.cubes.map(([cx, cy], c) => {
      let r = 0;
      for (let i = c * count; i < (c + 1) * count; i++) r = Math.max(r, Math.hypot(position.getX(i) - cx, position.getY(i) - cy));
      return r;
    });
    for (let a = 0; a < ICE.cubes.length; a++)
      for (let b = a + 1; b < ICE.cubes.length; b++) {
        const gap = Math.hypot(ICE.cubes[a][0] - ICE.cubes[b][0], ICE.cubes[a][1] - ICE.cubes[b][1]);
        expect(gap).toBeGreaterThan(reach[a] + reach[b]);
      }
  });

  it('출렁임은 0초에 멈춘 자세에서 시작하고 정한 높이·각 안에 있다', async () => {
    const { ICE, iceBob } = await import('./graphics/deskGlass');
    expect(iceBob(0)).toEqual({ lift: 0, turn: 0 });
    for (let t = 0; t < 30; t += 0.37) {
      const { lift, turn } = iceBob(t);
      expect(Math.abs(lift)).toBeLessThanOrEqual(ICE.bob.height + 1e-9);
      expect(Math.abs(turn)).toBeLessThanOrEqual(ICE.bob.turn + 1e-9);
    }
  });
});

describe('책상 위 멀티탭·충전기', () => {
  it('멀티탭은 바닥이 책상에 닿고 크기대로이며, 충전 케이블은 책상 위로 감겨 멀티탭 앞에 놓인다', async () => {
    const { POWER_STRIP, chargerCablePoints, cordPoints, powerStripGeometry } = await import('./graphics/deskPowerStrip');
    const { Vector3 } = await import('three');
    const { strip, cable, cord } = POWER_STRIP;
    const geometry = powerStripGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    // 멀티탭 전선만 책상 끝을 넘어 바닥까지 내려간다
    expect(box.min.z).toBeCloseTo(ROOM.floor, 0);
    expect(box.max.z).toBeLessThan(2);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 7) {
      expect(uv.getX(i)).toBeGreaterThan(0);
      expect(uv.getX(i)).toBeLessThan(1);
    }
    geometry.dispose();
    // 케이블은 충전기 위에서 시작하고, 첫 몇 점 뒤로는 책상 윗면 위(반지름 높이 이상)에 있으며 멀티탭 앞쪽에 감긴다
    const points = chargerCablePoints(new Vector3(-POWER_STRIP.socket.x, 0, 1.1));
    expect(points[0].z).toBeGreaterThan(strip.lower + strip.upper);
    for (const p of points) expect(p.z).toBeGreaterThanOrEqual(cable.radius - 1e-9);
    const coil = points.slice(6);
    for (const p of coil) {
      expect(p.y).toBeLessThan(-strip.width / 2);
      expect(p.z).toBeLessThan(cable.radius + cable.rise * cable.loops + 1e-9);
    }
    // 멀티탭 전선은 +x 끝에서 나와 책상 끝을 넘어 바닥에 눕는다
    const c = cordPoints();
    expect(c[0].x).toBeGreaterThan(strip.length / 2);
    expect(Math.max(...c.map((p) => p.x))).toBeGreaterThan(cord.edge);
    expect(c[c.length - 1].z).toBeCloseTo(ROOM.floor + cord.radius, 6);
  });
});

describe('책상 위 레트로 게임 컨트롤러', () => {
  it('패드는 바닥이 책상에 닿고 크기대로이며, 버튼은 윗면 판 위에, 팔레트 칸은 서로 다른 uv다', async () => {
    const { GAMEPAD, gamepadGeometry, gamepadSwatchUv, gamepadTop } = await import('./graphics/deskGamepad');
    const { width, depth } = GAMEPAD.body;
    const geometry = gamepadGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.z).toBeCloseTo(0, 3);
    // 가장 높은 곳은 십자 버튼 윗면 (몸체 + 판 + 버튼 높이)
    expect(box.max.z).toBeCloseTo(gamepadTop() + GAMEPAD.panel.thickness + GAMEPAD.dpad.height, 3);
    // 몸체 높이 아래의 점은 줄·플러그가 아니면 몸체 윤곽 안이다: 몸체 너비·깊이를 넘는 점은 모두 줄 높이(플러그 높이) 안이다
    const position = geometry.attributes.position;
    const plugTop = GAMEPAD.plug.grip[2] + 1e-6;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const outside = Math.abs(x) > width / 2 + 1e-6 || Math.abs(y) > depth / 2 + 1e-6;
      // 줄 꺾임 막이는 위쪽 끝 몸체 높이에서 나온다
      if (outside && y < depth / 2) expect(z).toBeLessThanOrEqual(plugTop);
    }
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 5) {
      expect(uv.getX(i)).toBeGreaterThan(0);
      expect(uv.getX(i)).toBeLessThan(1);
    }
    // 그리기 호출 하나에 삼각형은 작게 (프로파일러 값 견적)
    expect(position.count / 3).toBeLessThan(6000);
    geometry.dispose();
    const swatches = ['shellTop', 'shellBottom', 'panel', 'dpad', 'buttonA', 'buttonB', 'rubber', 'cable', 'steel'] as const;
    const uvs = swatches.map((s) => gamepadSwatchUv(s).join());
    expect(new Set(uvs).size).toBe(uvs.length);
  });

  it('줄은 위쪽 끝에서 나와 책상에 눕고, 몸체를 뚫지 않고 둘레를 돈다', async () => {
    const { GAMEPAD, cableExit, gamepadCablePoints, gamepadTop } = await import('./graphics/deskGamepad');
    const { CatmullRomCurve3 } = await import('three');
    const { width, depth, corner } = GAMEPAD.body;
    const r = GAMEPAD.cable.radius;
    const points = gamepadCablePoints();
    expect(points[0].equals(cableExit())).toBe(true);
    expect(points[0].y).toBeGreaterThan(depth / 2);
    // 곡선을 따라 고르게 찍은 점: 책상 위이고, 몸체 높이 가운데 아래로 내려온 뒤에는 둥근 몸체 윤곽 밖(줄 반지름만큼 띄움)이다
    const curve = new CatmullRomCurve3(points, false, 'centripetal');
    for (const p of curve.getSpacedPoints(200)) {
      expect(p.z).toBeGreaterThanOrEqual(r - 1e-3);
      if (p.z > gamepadTop() / 2 - 1e-6) continue;
      // 둥근 네모 몸체 윤곽까지의 거리 (모서리 반지름 corner)
      const qx = Math.max(Math.abs(p.x) - (width / 2 - corner), 0);
      const qy = Math.max(Math.abs(p.y) - (depth / 2 - corner), 0);
      expect(Math.hypot(qx, qy) - corner, `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBeGreaterThanOrEqual(r - 1e-3);
    }
    // 끝은 패드 앞을 지나 책상에 눕는다
    const end = points[points.length - 1];
    expect(end.y).toBeLessThan(-depth / 2);
    expect(end.z).toBeLessThan(r * 1.5);
  });

  it('배치 파일 자리에서 책상 앞 끝 안에 있고, 디스크 무더기·이어폰과 겹치지 않는다', async () => {
    const { gamepadGeometry } = await import('./graphics/deskGamepad');
    const { discPileItems } = await import('./graphics/deskDiscs');
    const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    const [gx, gy, gturn, gscale] = spotOf('gamepad');
    const toDesk = (x: number, y: number): [number, number] => [
      gx + (Math.cos(gturn) * x - Math.sin(gturn) * y) * gscale,
      gy + (Math.sin(gturn) * x + Math.cos(gturn) * y) * gscale,
    ];
    // (u, v)가 가운데 (cx, cy), 돌림 turn, 반폭 hw·hd인 네모 안인지
    const inRect = (x: number, y: number, cx: number, cy: number, turn: number, hw: number, hd: number) => {
      const dx = x - cx;
      const dy = y - cy;
      return Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) < hw && Math.abs(-dx * Math.sin(turn) + dy * Math.cos(turn)) < hd;
    };
    const pile = discPileItems(spotOf('discs') as [number, number, number, number, number]);
    // 이어폰은 외부 모델(가로 14.2 × 세로 11.2cm)이라 그 크기의 네모로 본다
    const [ex, ey, eturn, escale] = spotOf('earphones');
    const geometry = gamepadGeometry();
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i += 3) {
      const [x, y] = toDesk(position.getX(i), position.getY(i));
      expect(x).toBeGreaterThan(DESK_EDGES.left);
      expect(x).toBeLessThan(DESK_EDGES.right);
      expect(y).toBeGreaterThan(DESK_EDGES.front);
      for (const item of pile) {
        const hit =
          item.shape.kind === 'box'
            ? inRect(x, y, item.x, item.y, item.turn, item.shape.width / 2, item.shape.depth / 2)
            : Math.hypot(x - item.x, y - item.y) < item.shape.radius;
        expect(hit, `디스크 무더기 (${x.toFixed(2)}, ${y.toFixed(2)})`).toBe(false);
      }
      expect(inRect(x, y, ex, ey, eturn, (1.58 / 2) * escale, (1.25 / 2) * escale), `이어폰 (${x.toFixed(2)}, ${y.toFixed(2)})`).toBe(false);
    }
    geometry.dispose();
  });
});

describe('책상 위 필기도구', () => {
  it('연필꽂이 안 막대는 입술 아래에서 컵 벽 안에 있고, 연필은 입술 위로 나온다', async () => {
    const { STATIONERY, CUP_ITEMS, cupItemAxis, cupOuter, pencilCupGeometry, stickLength } = await import('./graphics/deskStationery');
    const { height, wall, base } = STATIONERY.cup;
    // 막대 축은 바닥에서 입술 높이까지 안 벽 안쪽을 지난다 (막대 반지름만큼 띄움)
    for (const item of CUP_ITEMS) {
      const { base: start, direction } = cupItemAxis(item);
      expect(start.z).toBeCloseTo(base, 6);
      expect(direction.z).toBeGreaterThan(Math.cos(0.4));
      for (let t = 0; t <= 1; t += 0.05) {
        const p = start.clone().addScaledVector(direction, ((height - base) / direction.z) * t);
        expect(Math.hypot(p.x, p.y) + 0.042).toBeLessThanOrEqual(cupOuter(p.z) - wall + 1e-6);
      }
      expect(stickLength(item.kind)).toBeGreaterThan((height - base) / direction.z + 0.3);
    }
    // 입술 아래에서는 어떤 점도 컵 바깥 벽 밖으로 나오지 않고, 바닥 밑으로 내려가지 않는다
    const geometry = pencilCupGeometry();
    const position = geometry.attributes.position;
    let top = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      expect(z).toBeGreaterThan(-1e-6);
      if (z < height - 0.02) expect(Math.hypot(x, y)).toBeLessThanOrEqual(cupOuter(z) + 1e-4);
      top = Math.max(top, z);
    }
    expect(top).toBeGreaterThan(height + 0.5);
    geometry.dispose();
  });

  it('막대 길이는 연필·볼펜 치수와 같고 팔레트 칸은 서로 다른 uv다', async () => {
    const { STATIONERY, stickLength, swatchUv } = await import('./graphics/deskStationery');
    expect(stickLength('pencil')).toBeCloseTo(STATIONERY.pencil.length, 6);
    expect(stickLength('redBlue')).toBeCloseTo(STATIONERY.pencil.length, 6);
    expect(stickLength('pen')).toBeCloseTo(STATIONERY.pen.length, 6);
    const uvs = (['yellow', 'wood', 'lead', 'ferrule', 'cupGlaze', 'cupCream', 'rubber', 'sleeve'] as const).map((s) => swatchUv(s).join());
    expect(new Set(uvs).size).toBe(uvs.length);
    for (const uv of uvs.map((u) => u.split(',').map(Number))) for (const c of uv) expect(c > 0 && c < 1).toBe(true);
  });

  it('눕힌 연필과 지우개는 책상(z 0)에 닿고, 연필은 육각 면 하나로 눕는다', async () => {
    const { STATIONERY, loosePencilGeometry, eraserGeometry } = await import('./graphics/deskStationery');
    const pencil = loosePencilGeometry();
    pencil.computeBoundingBox();
    const box = pencil.boundingBox!;
    expect(box.min.z).toBeCloseTo(0, 6);
    expect(box.max.x - box.min.x).toBeCloseTo(STATIONERY.loosePencil, 4);
    // 면으로 누우면 높이가 맞변 거리(√3 r)이고, 꼭짓점으로 서면 2r이다
    expect(box.max.z).toBeLessThan(STATIONERY.pencil.radius * 1.85);
    pencil.dispose();
    const eraser = eraserGeometry();
    eraser.computeBoundingBox();
    expect(eraser.boundingBox!.min.z).toBeCloseTo(0, 6);
    expect(eraser.boundingBox!.max.x).toBeCloseTo(STATIONERY.eraser.width / 2, 4);
    eraser.dispose();
  });
});

describe('책상 위 나무 라디오', () => {
  it('배치 파일 자리에서 책상 판 위(들어 올림 0), 책상 왼쪽·앞 끝 안에 있고 연필꽂이·디스크 무더기·연필·지우개와 겹치지 않는다', async () => {
    const { RADIO } = await import('./graphics/deskRadio');
    const { STATIONERY } = await import('./graphics/deskStationery');
    const { discPileItems } = await import('./graphics/deskDiscs');
    const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    const [rx, ry, turn, scale, lift] = spotOf('radio');
    expect(lift ?? 0).toBe(0);
    const inRect = (x: number, y: number, cx: number, cy: number, t: number, hw: number, hd: number) => {
      const dx = x - cx;
      const dy = y - cy;
      return Math.abs(dx * Math.cos(t) + dy * Math.sin(t)) < hw && Math.abs(-dx * Math.sin(t) + dy * Math.cos(t)) < hd;
    };
    const pile = discPileItems(spotOf('discs') as [number, number, number, number, number]);
    const [cx, cy] = spotOf('pencilCup');
    // 바닥 네모: 원점은 몸통 바닥 앞 가장자리 가운데, 앞(−y)으로 손잡이 두께만큼 더 나온다
    const { width, depth } = RADIO;
    const front = -RADIO.knob.length;
    for (let i = 0; i <= 30; i++)
      for (let j = 0; j <= 10; j++) {
        const lx = -width / 2 + (width * i) / 30;
        const ly = front + ((depth - front) * j) / 10;
        const x = rx + (Math.cos(turn) * lx - Math.sin(turn) * ly) * scale;
        const y = ry + (Math.sin(turn) * lx + Math.cos(turn) * ly) * scale;
        const at = `(${x.toFixed(2)}, ${y.toFixed(2)})`;
        expect(x, at).toBeGreaterThan(DESK_EDGES.left);
        expect(y, at).toBeGreaterThan(DESK_EDGES.front);
        expect(Math.hypot(x - cx, y - cy), `연필꽂이 ${at}`).toBeGreaterThan(STATIONERY.cup.top);
        for (const item of pile) {
          const hit =
            item.shape.kind === 'box'
              ? inRect(x, y, item.x, item.y, item.turn, item.shape.width / 2, item.shape.depth / 2)
              : Math.hypot(x - item.x, y - item.y) < item.shape.radius;
          expect(hit, `디스크 무더기 ${at}`).toBe(false);
        }
        // 옮긴 연필(가는 막대라 표본 간격보다 넓게 반 폭 0.1)·지우개와도 겹치지 않는다
        for (const [id, hw, hd] of [['pencil', STATIONERY.loosePencil / 2, 0.1], ['eraser', STATIONERY.eraser.width / 2, STATIONERY.eraser.depth / 2]] as const) {
          const [px, py, pturn, pscale] = spotOf(id);
          expect(inRect(x, y, px, py, pturn, hw * pscale, hd * pscale), `${id} ${at}`).toBe(false);
        }
      }
  });
});

describe('라디오 위 작은 화분', () => {
  it('화분 바닥은 z 0에 닿고, 잎과 줄기는 흙보다 위·화분 테두리 바깥 또는 위에 있으며 작다', async () => {
    const { PLANT, plantGeometry, potOuter, potHeight } = await import('./graphics/deskPlant');
    const geometry = plantGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.z).toBeCloseTo(0, 6);
    // 화분 바닥은 바닥 반지름 안이다
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const r = Math.hypot(x, y);
      if (z < 0.01) expect(r).toBeLessThanOrEqual(PLANT.pot.bottom + 1e-6);
      // 화분 벽 높이 아래에서는 바깥 벽 밖으로 나온 점은 잎이고, 그래도 바닥(z 0)에 닿지 않는다
      if (r > potOuter(z) + 1e-3 && z < potHeight()) expect(z).toBeGreaterThan(0.2);
    }
    // 키 약 11cm 안, 잎 퍼짐 지름 약 12cm 안 (월드 1 = 9cm)
    expect(box.max.z).toBeLessThan(1.4);
    expect(Math.max(-box.min.x, box.max.x, -box.min.y, box.max.y)).toBeLessThan(0.75);
    // 삼각형 2천 개 안 (메시 하나)
    expect(position.count / 3).toBeLessThan(2000);
    geometry.dispose();
  });

  it('배치 파일 자리에서 라디오 윗면 높이로 들려 있고, 화분 바닥이 라디오 윗면 평평한 곳 안에 있다', async () => {
    const { RADIO } = await import('./graphics/deskRadio');
    const { PLANT } = await import('./graphics/deskPlant');
    const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    const [rx, ry, rturn, rscale, rlift = 0] = spotOf('radio');
    const [px, py, , pscale, plift] = spotOf('plant');
    expect(plift).toBeCloseTo(rlift + RADIO.height * rscale, 2);
    // 화분 가운데를 라디오 제 좌표로 (원점은 몸통 바닥 앞 가장자리 가운데, y는 뒤)
    const dx = (px - rx) / rscale;
    const dy = (py - ry) / rscale;
    const lx = Math.cos(rturn) * dx + Math.sin(rturn) * dy;
    const ly = -Math.sin(rturn) * dx + Math.cos(rturn) * dy;
    const r = (PLANT.pot.bottom * pscale) / rscale;
    expect(Math.abs(lx) + r).toBeLessThan(RADIO.width / 2 - RADIO.radius);
    expect(ly - r).toBeGreaterThan(RADIO.radius);
    expect(ly + r).toBeLessThan(RADIO.depth - RADIO.radius);
  });
});

describe('라디오 위 카세트테이프 더미', () => {
  it('셋이 겹치지 않고 차례로 쌓이며, 바닥은 z 0에 닿고 작다', async () => {
    const { CASSETTES, CASSETTE_STACKS, cassettesGeometry, stackBases, stackHeight } = await import('./graphics/deskCassettes');
    const geometry = cassettesGeometry();
    const box = geometry.boundingBox;
    expect(box.min.z).toBeCloseTo(0, 6);
    expect(box.max.z).toBeCloseTo(stackHeight(), 6);
    // 높이 약 4.6cm (월드 1 = 9cm), 두 손바닥 안
    expect(stackHeight()).toBeLessThan(0.6);
    const bases = stackBases();
    const stack = CASSETTE_STACKS.radio;
    stack.forEach((item, i) => {
      if (i > 0) expect(bases[i]).toBeCloseTo(bases[i - 1] + CASSETTES[stack[i - 1].kind].height, 6);
      // 알맹이 테이프는 케이스보다 작고 맨 위에만 얹힌다
      if (item.kind === 'tape') expect(i).toBe(stack.length - 1);
    });
    expect(CASSETTES.tape.length).toBeLessThan(CASSETTES.box.length);
    expect(CASSETTES.tape.width).toBeLessThan(CASSETTES.box.width);
    // 삼각형 100개 안 (상자 셋, 메시 하나)
    expect(geometry.attribute('position').count / 3).toBeLessThan(100);
  });

  it('배치 파일 자리에서 라디오 윗면 평평한 곳 안에 있고, 화분 잎·줄기와 닿지 않는다', async () => {
    const { RADIO } = await import('./graphics/deskRadio');
    const { plantGeometry } = await import('./graphics/deskPlant');
    const { CASSETTES, CASSETTE_STACKS, stackBases, stackCorners } = await import('./graphics/deskCassettes');
    const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    const [rx, ry, rturn, rscale, rlift = 0] = spotOf('radio');
    const [cx, cy, cturn, cscale, clift = 0] = spotOf('cassettes');
    const [px, py, pturn, pscale, plift = 0] = spotOf('plant');
    expect(cscale).toBe(1);
    expect(clift).toBeCloseTo(rlift + RADIO.height * rscale, 2);
    const toDesk = (p: { x: number; y: number }) => ({ x: cx + Math.cos(cturn) * p.x - Math.sin(cturn) * p.y, y: cy + Math.sin(cturn) * p.x + Math.cos(cturn) * p.y });
    // 귀퉁이마다 라디오 제 좌표 (원점은 몸통 바닥 앞 가장자리 가운데, y는 뒤)에서 둥근 모서리 안쪽 평평한 윗면 안
    for (const corners of stackCorners()) {
      for (const corner of corners) {
        const d = toDesk(corner);
        const dx = (d.x - rx) / rscale;
        const dy = (d.y - ry) / rscale;
        const lx = Math.cos(rturn) * dx + Math.sin(rturn) * dy;
        const ly = -Math.sin(rturn) * dx + Math.cos(rturn) * dy;
        expect(Math.abs(lx)).toBeLessThan(RADIO.width / 2 - RADIO.radius);
        expect(ly).toBeGreaterThan(RADIO.radius);
        expect(ly).toBeLessThan(RADIO.depth - RADIO.radius);
      }
    }
    // 화분 지오메트리의 모든 점이 쌓인 상자들에서 약 4mm 넘게 떨어져 있다
    const bases = stackBases();
    const plant = plantGeometry();
    const position = plant.attributes.position;
    let clearance = Infinity;
    for (let i = 0; i < position.count; i++) {
      const [x0, y0, z0] = [position.getX(i) * pscale, position.getY(i) * pscale, position.getZ(i) * pscale];
      const wx = px + Math.cos(pturn) * x0 - Math.sin(pturn) * y0 - cx;
      const wy = py + Math.sin(pturn) * x0 + Math.cos(pturn) * y0 - cy;
      const z = plift + z0 - clift;
      const sx = Math.cos(cturn) * wx + Math.sin(cturn) * wy;
      const sy = -Math.sin(cturn) * wx + Math.cos(cturn) * wy;
      CASSETTE_STACKS.radio.forEach((item, k) => {
        const size = CASSETTES[item.kind];
        const qx = sx - item.x;
        const qy = sy - item.y;
        const ix = Math.cos(item.turn) * qx + Math.sin(item.turn) * qy;
        const iy = -Math.sin(item.turn) * qx + Math.cos(item.turn) * qy;
        const ex = Math.max(Math.abs(ix) - size.length / 2, 0);
        const ey = Math.max(Math.abs(iy) - size.width / 2, 0);
        const ez = Math.max(bases[k] - z, z - bases[k] - size.height, 0);
        clearance = Math.min(clearance, Math.hypot(ex, ey, ez));
      });
    }
    plant.dispose();
    expect(clearance).toBeGreaterThan(0.04);
  });

  it('케이스 등이 방 쪽(책상 +x)을 본다', async () => {
    const spot = DESK_LAYOUT.objects.find((o) => o.id === 'cassettes')!.spot;
    // 그룹 +y(케이스 등)를 책상으로 돌리면 +x 쪽이다
    const turn = spot[2];
    expect(-Math.sin(turn)).toBeGreaterThan(0.95);
  });
});

describe('본체 위 카세트테이프 더미', () => {
  /** 책상 판 점 → 놓인 물건 제 좌표 (크기로 나눈다) */
  const toLocal = (id: string, x: number, y: number) => {
    const [ox, oy, turn, scale] = DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
    const dx = (x - ox) / scale;
    const dy = (y - oy) / scale;
    return { x: Math.cos(turn) * dx + Math.sin(turn) * dy, y: -Math.sin(turn) * dx + Math.cos(turn) * dy };
  };

  it('본체 윗면에 놓여, 큰 모니터 받침·목에 닿지 않고 본체 가장자리 안에 있으며 모니터 앞판 밑보다 낮다', async () => {
    const { MONITOR } = await import('./graphics/deskMonitor');
    const { COMPUTER } = await import('./graphics/deskComputer');
    const { stackCorners, stackHeight } = await import('./graphics/deskCassettes');
    const [cx, cy, cturn, cscale, clift = 0] = DESK_LAYOUT.objects.find((o) => o.id === 'cassettesCase')!.spot;
    const [, , , mscale, mlift = 0] = DESK_LAYOUT.objects.find((o) => o.id === 'monitor')!.spot;
    expect(cscale).toBe(1);
    expect(mscale).toBe(1);
    // 본체 윗면 높이로 들어 올렸다 (모니터도 같은 높이에 선다)
    expect(clift).toBeCloseTo(COMPUTER.height, 6);
    expect(mlift).toBeCloseTo(COMPUTER.height, 6);
    const margin = 0.05;
    const k = MONITOR.scale;
    for (const corners of stackCorners('case')) {
      for (const corner of corners) {
        const x = cx + Math.cos(cturn) * corner.x - Math.sin(cturn) * corner.y;
        const y = cy + Math.sin(cturn) * corner.x + Math.cos(cturn) * corner.y;
        // 본체 윗면 안 (원점은 바닥 앞 가장자리 가운데)
        const c = toLocal('computer', x, y);
        expect(Math.abs(c.x), `computer side ${x.toFixed(2)} ${y.toFixed(2)}`).toBeLessThan(COMPUTER.width / 2 - margin);
        expect(c.y).toBeGreaterThan(margin);
        expect(c.y).toBeLessThan(COMPUTER.depth - margin);
        // 큰 모니터 받침: 타원 (`tools/blender/crtMonitor.py`의 base: 반지름 0.15 × 0.125m, 가운데 y 0.09m) 밖
        const m = toLocal('monitor', x, y);
        const ex = m.x / (0.15 * k + margin);
        const ey = (m.y - 0.09 * k) / (0.125 * k + margin);
        expect(ex * ex + ey * ey, `monitor base ${x.toFixed(2)} ${y.toFixed(2)}`).toBeGreaterThan(1);
        // 목 (0.15 × 0.13m 상자, 가운데 y 0.10m) 밖
        const inNeck = Math.abs(m.x) < 0.075 * k + margin && Math.abs(m.y - 0.1 * k) < 0.065 * k + margin;
        expect(inNeck).toBe(false);
      }
    }
    // 모니터 앞판·몸통 밑면(0.075m)보다 낮아 그 밑에 들어간다
    expect(stackHeight('case')).toBeLessThan(0.075 * k - 0.1);
    // 받침 오른쪽 (카메라에서 보이는 쪽)이다
    expect(toLocal('monitor', cx, cy).x).toBeGreaterThan(0);
  });

  it('두 더미는 같은 재질을 쓰고 그림이 다르다', async () => {
    const { CASSETTE_STACKS } = await import('./graphics/deskCassettes');
    const arts = (stack: keyof typeof CASSETTE_STACKS) => CASSETTE_STACKS[stack].map((item) => item.art);
    for (const art of arts('case')) expect(arts('radio')).not.toContain(art);
  });
});

describe('명함꽂이와 내 명함', () => {
  const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
  /** 책상 판 점 → 놓인 물건 제 좌표 (크기로 나눈다) */
  const toLocal = (id: string, x: number, y: number) => {
    const [ox, oy, turn, scale] = spotOf(id);
    const dx = (x - ox) / scale;
    const dy = (y - oy) / scale;
    return { x: Math.cos(turn) * dx + Math.sin(turn) * dy, y: -Math.sin(turn) * dx + Math.cos(turn) * dy };
  };
  /** 명함꽂이 바닥 네 귀퉁이와 변 가운데 (책상 판) */
  const footprint = async () => {
    const { businessCardFootprint } = await import('./graphics/deskBusinessCard');
    const [cx, cy, turn, scale] = spotOf('businessCard');
    const corners = businessCardFootprint();
    const points = corners.flatMap((p, i) => {
      const q = corners[(i + 1) % corners.length];
      return [p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }];
    });
    return points.map((p) => ({
      x: cx + scale * (Math.cos(turn) * p.x - Math.sin(turn) * p.y),
      y: cy + scale * (Math.sin(turn) * p.x + Math.cos(turn) * p.y),
    }));
  };

  it('명함은 9 × 5.5cm이고, 명함꽂이와 한 메시(삼각형 48개)이며 바닥이 z 0에 닿는다', async () => {
    const { BUSINESS_CARD, businessCardGeometry } = await import('./graphics/deskBusinessCard');
    expect(BUSINESS_CARD.card.width * 9).toBeCloseTo(9, 1);
    expect(BUSINESS_CARD.card.height * 9).toBeCloseTo(5.5, 1);
    const geometry = businessCardGeometry();
    expect(geometry.attribute('position').count / 3).toBe(48);
    const box = geometry.boundingBox;
    expect(box.min.z).toBeCloseTo(0, 6);
    // 명함 윗끝이 등받이 위로 나와 글이 가리지 않는다
    expect(box.max.z).toBeGreaterThan(BUSINESS_CARD.base.height + BUSINESS_CARD.rest.height * Math.cos(BUSINESS_CARD.rest.lean));
    const corners = (await import('./graphics/deskBusinessCard')).businessCardFootprint();
    expect(box.max.y).toBeLessThanOrEqual(Math.max(...corners.map((c) => c.y)) + 1e-6);
    expect(box.min.y).toBeGreaterThanOrEqual(Math.min(...corners.map((c) => c.y)) - 1e-6);
  });

  it('명함에는 이미 공개된 이름·소개·주소만 영문으로 있고 전화번호·이메일은 없다', async () => {
    const { CARD_TEXT } = await import('./graphics/deskBusinessCard');
    const all = [CARD_TEXT.brand, CARD_TEXT.name, CARD_TEXT.line, ...CARD_TEXT.links.flatMap((l) => [l.label, l.value])].join('\n');
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/\d{3,}/);
    expect(CARD_TEXT.links.map((l) => l.value)).toEqual(['agagtmdtlr.github.io/SlopBlog', 'github.com/agagtmdtlr']);
    // 모두 영문 (2026-12-13 사용자 요청)
    expect(all).toMatch(/^[\x20-\x7e\n]+$/);
  });

  it('배치 파일 자리에서 책상 위에 있고, 마우스·마우스 선·물컵·달력·멀티탭에 닿지 않으며 메인 카메라 쪽을 본다', async () => {
    const { MOUSE, cablePoints } = await import('./graphics/deskMouse');
    const { GLASS } = await import('./graphics/deskGlass');
    const { CALENDAR } = await import('./graphics/deskCalendar');
    const { POWER_STRIP } = await import('./graphics/deskPowerStrip');
    const points = await footprint();
    const margin = 0.05;
    for (const { x, y } of points) {
      const where = `${x.toFixed(2)} ${y.toFixed(2)}`;
      expect(x, where).toBeGreaterThan(DESK_EDGES.left);
      expect(x, where).toBeLessThan(DESK_EDGES.right);
      expect(y, where).toBeGreaterThan(DESK_EDGES.front);
      expect(y, where).toBeLessThan(DESK_EDGES.back);
      const m = toLocal('mouse', x, y);
      expect(Math.abs(m.x) < MOUSE.halfWidth * 1.3 + margin && Math.abs(m.y) < MOUSE.halfLength + margin, `mouse ${where}`).toBe(false);
      const g = toLocal('glass', x, y);
      expect(Math.hypot(g.x, g.y) * spotOf('glass')[3], `glass ${where}`).toBeGreaterThan(GLASS.topRadius * spotOf('glass')[3] + margin);
      // 멀티탭 (원점은 바닥 가운데): 몸통과 왼쪽(−x)에 꽂힌 충전기
      const p = toLocal('powerStrip', x, y);
      expect(Math.abs(p.x) < POWER_STRIP.strip.length / 2 + margin && Math.abs(p.y) < POWER_STRIP.strip.width / 2 + margin, `power strip ${where}`).toBe(false);
      // 달력: ㅅ자 판 두 장이 바닥에서 앞뒤로 벌어진 폭 안
      const c = toLocal('calendar', x, y);
      const calendarHalfDepth = CALENDAR.height * Math.sin(CALENDAR.lean) + CALENDAR.stack;
      expect(Math.abs(c.x) < CALENDAR.width / 2 + margin && Math.abs(c.y) < calendarHalfDepth + margin, `calendar ${where}`).toBe(false);
    }
    // 물컵 (명함과 자리를 바꿔 마우스와 달력 사이, 2026-12-13 사용자 요청): 바닥 둘레가 마우스·달력에 닿지 않는다
    const [gx, gy, , gscale] = spotOf('glass');
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = gx + Math.cos(a) * GLASS.topRadius * gscale;
      const y = gy + Math.sin(a) * GLASS.topRadius * gscale;
      const where = `${x.toFixed(2)} ${y.toFixed(2)}`;
      const m = toLocal('mouse', x, y);
      expect(Math.abs(m.x) < MOUSE.halfWidth * 1.3 && Math.abs(m.y) < MOUSE.halfLength, `glass-mouse ${where}`).toBe(false);
      const c = toLocal('calendar', x, y);
      const calendarHalfDepth = CALENDAR.height * Math.sin(CALENDAR.lean) + CALENDAR.stack;
      expect(Math.abs(c.x) < CALENDAR.width / 2 && Math.abs(c.y) < calendarHalfDepth, `glass-calendar ${where}`).toBe(false);
    }
    // 마우스 선 (마우스 제 좌표의 점들): 명함꽂이 바닥 안을 지나지 않는다
    const { businessCardFootprint } = await import('./graphics/deskBusinessCard');
    const [mx, my, mturn] = spotOf('mouse');
    const [cx, cy, cturn, cscale] = spotOf('businessCard');
    const corners = businessCardFootprint();
    const minX = Math.min(...corners.map((p) => p.x)) - margin;
    const maxX = Math.max(...corners.map((p) => p.x)) + margin;
    const minY = Math.min(...corners.map((p) => p.y)) - margin;
    const maxY = Math.max(...corners.map((p) => p.y)) + margin;
    for (const p of cablePoints()) {
      const x = mx + Math.cos(mturn) * p.x - Math.sin(mturn) * p.y;
      const y = my + Math.sin(mturn) * p.x + Math.cos(mturn) * p.y;
      const dx = (x - cx) / cscale;
      const dy = (y - cy) / cscale;
      const u = Math.cos(cturn) * dx + Math.sin(cturn) * dy;
      const v = -Math.sin(cturn) * dx + Math.cos(cturn) * dy;
      expect(u > minX && u < maxX && v > minY && v < maxY, `cable ${x.toFixed(2)} ${y.toFixed(2)}`).toBe(false);
    }
    // 명함 앞면(제 좌표 −y)이 책상 판 위에서 본 메인 카메라 쪽으로 30° 안에서 향한다
    // 카메라 월드 자리를 눕힌 책상 판 좌표로 (뿌리는 x축으로 −POSE.tiltX 돌았다)
    const { POSE } = await import('./layout');
    const [px, py, pz] = (LAYOUT_DATA as { camera: { position: number[] } }).camera.position;
    const camera = { x: px, y: py * Math.cos(POSE.tiltX) - pz * Math.sin(POSE.tiltX) };
    const facing = { x: Math.sin(cturn), y: -Math.cos(cturn) };
    const toCamera = { x: camera.x - cx, y: camera.y - cy };
    const cos = (facing.x * toCamera.x + facing.y * toCamera.y) / Math.hypot(toCamera.x, toCamera.y);
    expect(cos).toBeGreaterThan(Math.cos((30 * Math.PI) / 180));
  });
});

describe('책상 밑 바닥 선풍기', () => {
  it('날개는 철망 테와 앞뒤 철망 사이에서 돌고, 선풍기는 책상 상판 밑에 들어간다', async () => {
    const { FAN, guardBack, guardFront, rotorGeometry } = await import('./graphics/deskFan');
    const { DESK } = await import('./graphics/studentDesk');
    const rotor = rotorGeometry();
    const position = rotor.attributes.position;
    let reach = 0;
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i), position.getZ(i));
      const y = FAN.blades.y + position.getY(i);
      reach = Math.max(reach, r);
      // 날개 어느 점이든 그 반지름의 앞 철망보다 뒤, 뒤 철망보다 앞에 있다 (철사 굵기만큼 띄운다)
      expect(y, `vertex ${i} front`).toBeGreaterThan(guardFront(r) + 0.03);
      expect(y, `vertex ${i} back`).toBeLessThan(guardBack(r) - 0.03);
    }
    // 날개 끝이 철망 테(굵기 포함)에 닿지 않는다
    expect(reach).toBeLessThan(FAN.guard.radius - 0.1);
    // 젖힌 머리 윗끝이 상판 밑면보다 낮다
    expect(FAN.head.z + FAN.guard.radius + 0.1).toBeLessThan(DESK.height - DESK.thickness);
    rotor.dispose();
  });

  it('책상 밑에 놓으면 받침은 옆판 안쪽, 머리는 뒤 가림판 앞에 있다', async () => {
    const { fanOutline } = await import('./graphics/deskFan');
    const { DESK } = await import('./graphics/studentDesk');
    const fan = DESK_LAYOUT.objects.find((o) => o.kind === 'fan');
    expect(fan).toBeDefined();
    const [x, y, turn, scale] = fan!.spot;
    // 상판 밑에 들어간 자리만 본다 (책상 앞으로 꺼내 두면 막는 것이 없다)
    if (y < DESK_EDGES.front) return;
    const panelX = DESK_EDGES.left + 0.7;
    const at = ([px, py]: [number, number]) => [x + (px * Math.cos(turn) - py * Math.sin(turn)) * scale, y + (px * Math.sin(turn) + py * Math.cos(turn)) * scale];
    const { base, head } = fanOutline();
    // 뒤 가림판은 바닥에서 약 3.7 위부터라 납작한 받침은 그 밑으로 들어가도 되지만 책상 뒤 끝은 넘지 않는다
    for (const point of base) {
      const [wx, wy] = at(point);
      expect(wx).toBeGreaterThan(panelX);
      expect(wy).toBeLessThan(DESK_EDGES.back);
    }
    for (const point of head) {
      const [wx, wy] = at(point);
      expect(wx).toBeGreaterThan(panelX);
      expect(wy).toBeLessThan(DESK.back - 0.6);
    }
  });

  it('켜면 날개가 정한 빠르기로 올라가고, 끄면 더 천천히 멎어 0이 된다', async () => {
    const { FAN, fanSpeedStep } = await import('./graphics/deskFan');
    const run = (speed: number, on: boolean, seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 30) speed = fanSpeedStep(speed, on, 1 / 30);
      return speed;
    };
    // 켤 때: 반 초면 절반을 넘고 4초면 다 오른다. 넘지 않는다
    expect(run(0, true, 0.5)).toBeGreaterThan(FAN.spin / 2);
    expect(run(0, true, 4)).toBeCloseTo(FAN.spin, 2);
    expect(run(0, true, 10)).toBeLessThanOrEqual(FAN.spin);
    // 끌 때: 켤 때보다 느리게 줄고, 몇 초 안에 정확히 0으로 멎는다
    expect(run(FAN.spin, false, 0.5)).toBeGreaterThan(FAN.spin - run(0, true, 0.5));
    expect(run(FAN.spin, false, 8)).toBe(0);
    expect(fanSpeedStep(0, false, 1 / 30)).toBe(0);
    // 시간이 안 지나면 그대로다 (한 프레임에 여러 번 불려도 같다)
    expect(fanSpeedStep(0.7, true, 0)).toBeCloseTo(0.7, 10);
    // 바람 소리가 부푸는 날개 수는 실제 날개 수다
    const { FAN_SPIN } = await import('./fanSpin');
    expect(FAN_SPIN.blades).toBe(FAN.blades.count);
  });
});

describe('책상 위 스마트폰', () => {
  it('케이스는 폭·길이·두께 안에 바닥이 책상에 닿고, 화면 유리는 케이스 윗면 바로 위 테두리 안에 0~1 uv로 깔린다', async () => {
    const { PHONE, phoneCaseGeometry, phoneGlass, phoneGlassGeometry } = await import('./graphics/deskPhone');
    const body = phoneCaseGeometry();
    body.computeBoundingBox();
    const box = body.boundingBox!;
    expect(box.min.z).toBeCloseTo(0, 5);
    expect(box.max.z).toBeCloseTo(PHONE.thickness, 5);
    expect(box.max.y).toBeCloseTo(PHONE.length / 2, 5);
    expect(box.min.y).toBeCloseTo(-PHONE.length / 2, 5);
    // 옆 단추만 케이스 옆면 밖으로 조금 나온다
    expect(box.max.x).toBeGreaterThan(PHONE.width / 2);
    expect(box.max.x).toBeLessThan(PHONE.width / 2 + 0.02);

    const glass = phoneGlassGeometry();
    glass.computeBoundingBox();
    const size = phoneGlass();
    expect(glass.boundingBox!.max.x).toBeCloseTo(size.width / 2, 5);
    expect(glass.boundingBox!.max.y).toBeCloseTo(size.length / 2, 5);
    expect(glass.boundingBox!.min.z).toBeGreaterThan(PHONE.thickness);
    expect(glass.boundingBox!.max.z).toBeLessThan(PHONE.thickness + 0.01);
    // 유리는 케이스 윗면(둥글린 가장자리 안쪽 평평한 곳) 안에 있다
    expect(size.width).toBeLessThan(PHONE.width - PHONE.bevel * 2);
    expect(size.length).toBeLessThan(PHONE.length - PHONE.bevel * 2);
    const uv = glass.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getX(i)).toBeLessThanOrEqual(1 + 1e-6);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(-1e-6);
      expect(uv.getY(i)).toBeLessThanOrEqual(1 + 1e-6);
    }
  });

  it('잠금 화면 글자는 24시간 HH:MM과 M월 D일 X요일이다', async () => {
    const { lockText } = await import('./graphics/deskPhone');
    expect(lockText(new Date(2026, 11, 13, 7, 5))).toEqual({ time: '07:05', date: '12월 13일 일요일' });
    expect(lockText(new Date(2027, 0, 4, 23, 59))).toEqual({ time: '23:59', date: '1월 4일 월요일' });
  });
});

describe('모니터 뒤 벽의 영화 포스터', () => {
  it('포스터 판은 벽에서 떠 있고 아래 모서리만 조금 들뜬다', async () => {
    const { POSTER, posterGeometry } = await import('./graphics/deskPoster');
    const geometry = posterGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.min.z).toBeGreaterThanOrEqual(POSTER.gap - 1e-6);
    expect(box.max.z).toBeLessThanOrEqual(POSTER.gap + POSTER.curl + 0.01);
    expect(box.max.x - box.min.x).toBeCloseTo(POSTER.width);
    expect(box.max.y - box.min.y).toBeCloseTo(POSTER.height);
    geometry.dispose();
  });

  it('벽 자리는 뒤 벽에 세워 붙이고, 판 행렬과 같은 자리·방향이다', async () => {
    const { Group, Matrix4, Vector3 } = await import('three');
    const { placeOnWall } = await import('./graphics/deskObjects');
    const floorZ = -0.3;
    const poster = new Group();
    placeOnWall(poster, [2, 7, 0.1, 1.2, 0.05], floorZ);
    poster.updateMatrix();
    // 판 행렬(deskScene.ts의 벽 frame)로 같은 자리를 구한 것과 같다
    const frame = new Matrix4().makeTranslation(0, ROOM.back, floorZ).multiply(new Matrix4().makeRotationX(Math.PI / 2));
    const local = new Matrix4().makeRotationZ(0.1).setPosition(2, 7, 0.05).multiply(new Matrix4().makeScale(1.2, 1.2, 1.2));
    const expected = frame.multiply(local);
    poster.matrix.elements.forEach((v, i) => expect(v).toBeCloseTo(expected.elements[i], 6));
    // 앞면(제 z)은 방 쪽(−y)을 보고, 제 y는 위를 본다
    const front = new Vector3(0, 0, 1).transformDirection(poster.matrix);
    expect(front.y).toBeLessThan(-0.99);
    expect(new Vector3(0, 1, 0).transformDirection(poster.matrix).z).toBeGreaterThan(0.99);
    expect(poster.position.y).toBeCloseTo(ROOM.back - 0.05);
  });

  it('두 포스터는 서로 겹치지 않고 책상 윗면 위, 천장 아래, 방 좌우 벽 안에 있다', async () => {
    const { POSTER } = await import('./graphics/deskPoster');
    const rects = DESK_LAYOUT.objects
      .filter((o) => o.kind === 'ringsPoster' || o.kind === 'heroPoster')
      .map(({ id, spot: [x, y, turn, scale] }) => {
        // 기운 만큼 넉넉히 덮는 상자
        const c = Math.abs(Math.cos(turn));
        const s = Math.abs(Math.sin(turn));
        const hw = ((POSTER.width * c + POSTER.height * s) * scale) / 2;
        const hh = ((POSTER.width * s + POSTER.height * c) * scale) / 2;
        return { id, left: x - hw, right: x + hw, bottom: y - hh, top: y + hh };
      });
    expect(rects.map((r) => r.id).sort()).toEqual(['heroPoster', 'ringsPoster']);
    for (const r of rects) {
      expect(r.left, r.id).toBeGreaterThan(ROOM.left);
      expect(r.right, r.id).toBeLessThan(ROOM.right);
      expect(r.bottom, r.id).toBeGreaterThan(0);
      expect(r.top, r.id).toBeLessThan(ROOM.ceiling);
    }
    const [a, b] = rects;
    const apart = a.right < b.left || b.right < a.left || a.top < b.bottom || b.top < a.bottom;
    expect(apart).toBe(true);
  });
});

describe('벽걸이 에어컨', () => {
  it('옆모습은 벽(깊이 0)에서 앞판까지, 몸통 높이 안에 있고 앞면이 가운데로 불룩하다', async () => {
    const { AIRCON, airconFrontZ, airconProfile } = await import('./graphics/deskAircon');
    const points = airconProfile().getPoints();
    const h = AIRCON.height / 2;
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(AIRCON.depth);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(h + 1e-6);
    }
    expect(airconFrontZ(0.25)).toBeGreaterThan(airconFrontZ(1.2));
    expect(airconFrontZ(0.25)).toBeGreaterThan(airconFrontZ(-1));
    // 바람 날개는 아래 턱보다 앞으로 크게 나오지 않고 몸통 밑면 위아래 가까이에 있다
    expect(AIRCON.louver.to[0]).toBeLessThan(AIRCON.depth);
    expect(AIRCON.louver.to[1]).toBeGreaterThan(-h);
  });

  it('포스터 위, 천장 아래에 있고 몸통·호스가 포스터와 겹치지 않는다', async () => {
    const { AIRCON, hosePath } = await import('./graphics/deskAircon');
    const { POSTER } = await import('./graphics/deskPoster');
    const ac = DESK_LAYOUT.objects.find((o) => o.kind === 'aircon');
    expect(ac).toBeDefined();
    const [x, y, turn, scale] = ac!.spot;
    expect(Math.abs(turn)).toBeLessThan(0.05);
    const body = { left: x - (AIRCON.width * scale) / 2, right: x + (AIRCON.width * scale) / 2, bottom: y - (AIRCON.height * scale) / 2, top: y + (AIRCON.height * scale) / 2 };
    expect(body.top).toBeLessThan(ROOM.ceiling);
    expect(body.left).toBeGreaterThan(ROOM.left);
    expect(body.right).toBeLessThan(ROOM.right);
    // 호스는 굵기만큼 넉넉히 잰 점들
    const hose = hosePath()
      .getPoints(40)
      .map((p) => ({ x: x + p.x * scale, y: y + p.y * scale }));
    const pad = AIRCON.hose.radius * scale;
    for (const poster of DESK_LAYOUT.objects.filter((o) => o.kind === 'ringsPoster' || o.kind === 'heroPoster')) {
      const [px, py, , ps] = poster.spot;
      const r = { left: px - (POSTER.width * ps) / 2 - 0.1, right: px + (POSTER.width * ps) / 2 + 0.1, bottom: py - (POSTER.height * ps) / 2 - 0.1, top: py + (POSTER.height * ps) / 2 + 0.1 };
      expect(body.bottom, poster.id).toBeGreaterThan(r.top);
      for (const p of hose) {
        const inside = p.x + pad > r.left && p.x - pad < r.right && p.y + pad > r.bottom && p.y - pad < r.top;
        expect(inside, poster.id).toBe(false);
      }
    }
  });
});

describe('버튼·스피커 구멍', () => {
  const inside = (p: Point, poly: readonly Point[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const sockets = handheldSockets();
  const byName = (name: string) => sockets.find((s) => s.name === name)!;

  it('윤곽은 시계 반대 방향이고 접시 바닥은 테두리와 점 수가 같다', () => {
    for (const s of sockets) {
      const area = s.rim.reduce((sum, [x, y], i) => {
        const [nx, ny] = s.rim[(i + 1) % s.rim.length];
        return sum + x * ny - nx * y;
      }, 0);
      expect(area, s.name).toBeGreaterThan(0);
      if (s.floor) expect(s.floor.length, s.name).toBe(s.rim.length);
    }
  });

  it('구멍은 앞면 뚜껑 안에 있고 서로 겹치지 않는다', () => {
    const lid = { x0: -BODY.width / 2 + BODY.bevel, x1: BODY.width / 2 - BODY.bevel, y0: -BODY.height / 2 + BODY.bevel, y1: BODY.height / 2 - BODY.bevel };
    const corner = BODY.radii[2] - BODY.bevel;
    for (const s of sockets) {
      for (const [x, y] of s.rim) {
        expect(x > lid.x0 && x < lid.x1 && y > lid.y0 && y < lid.y1, s.name).toBe(true);
        // 오른쪽 아래 큰 둥근 모서리
        const cx = lid.x1 - corner;
        const cy = lid.y0 + corner;
        if (x > cx && y < cy) expect(Math.hypot(x - cx, y - cy), s.name).toBeLessThan(corner);
      }
    }
    for (const a of sockets) {
      for (const b of sockets) {
        if (a === b) continue;
        expect(a.rim.some((p) => inside(p, b.rim)), `${a.name} / ${b.name}`).toBe(false);
      }
    }
  });

  it('버튼은 구멍 벽과 틈을 두고 들어간다', () => {
    for (const name of ['a', 'b'] as const) {
      const c = toModel(FACE_BUTTONS[name].x, FACE_BUTTONS[name].y);
      const hole = byName(name).hole;
      for (const [x, y] of hole) expect(Math.hypot(x - c[0], y - c[1])).toBeCloseTo(FACE_BUTTONS.radius + SOCKET.gap);
      for (const p of circle(c, FACE_BUTTONS.radius + SOCKET.gap * 0.9)) expect(inside(p, hole)).toBe(true);
    }
    for (const name of ['select', 'start'] as const) {
      const c = toModel(PILLS[name].x, PILLS[name].y);
      const button = stadium(c, PILLS.length + SOCKET.gap * 1.8, PILLS.thickness + SOCKET.gap * 1.8, PILLS.angle);
      for (const p of button) expect(inside(p, byName(name).hole), name).toBe(true);
    }
    const dpad = byName('dpad');
    const c = toModel(DPAD.x, DPAD.y);
    for (const p of cross(c, DPAD.span + SOCKET.gap, DPAD.arm + SOCKET.gap)) expect(inside(p, dedupe(dpad.hole))).toBe(true);
    // 십자 구멍 모서리가 둥근 접시 바닥 안에 든다.
    for (const p of dedupe(dpad.hole)) expect(inside(p, dpad.floor!)).toBe(true);
  });

  it('눌린 버튼 밑도 구멍 밑바닥 위에 있다', () => {
    expect(FACE_BUTTONS.pressedLift - 7).toBeGreaterThan(-SOCKET.depth);
    expect(PILLS.pressedLift - (PILLS.lift + 3)).toBeGreaterThan(-SOCKET.depth);
    expect(-5 - Math.sin(DPAD.tilt) * (DPAD.span / 2)).toBeGreaterThan(-SOCKET.depth);
  });
});

describe('메인 페이지 튜닝', () => {
  it('저장된 tuning.json이 스키마와 맞는다', () => {
    expect(HOME_TUNING.problems).toEqual([]);
  });
});

describe('창문 아래 세계 지도 포스터', () => {
  it('종이는 네 모서리가 벽에 거의 붙고 가운데만 조금 뜬다', async () => {
    const { WORLD_MAP_POSTER: POSTER, worldMapGeometry, worldMapLift } = await import('./graphics/deskWorldMap');
    expect(worldMapLift(0, 0)).toBeCloseTo(POSTER.gap, 6);
    expect(worldMapLift(1, 1)).toBeCloseTo(POSTER.gap, 6);
    expect(worldMapLift(0.5, 0.5)).toBeCloseTo(POSTER.gap + POSTER.bulge, 6);
    const geometry = worldMapGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.x - box.min.x).toBeCloseTo(POSTER.width, 5);
    expect(box.max.y - box.min.y).toBeCloseTo(POSTER.height, 5);
    expect(box.min.z).toBeGreaterThan(0);
    geometry.dispose();
  });

  it('창문 아래 벽, 커튼 끝단 아래·바닥 위에 있고 책상 앞쪽이라 책상에 묻히지 않는다', async () => {
    const { WORLD_MAP_POSTER: POSTER } = await import('./graphics/deskWorldMap');
    const poster = DESK_LAYOUT.objects.find((o) => o.kind === 'worldMap');
    expect(poster).toBeDefined();
    const [x, y, turn, scale] = poster!.spot;
    // 기울인 종이의 네 모서리 (벽 x = 판 y, 벽 y = 판 z)
    const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [(sx * POSTER.width) / 2, (sy * POSTER.height) / 2]));
    for (const [cx, cy] of corners) {
      const wallX = x + (cx * Math.cos(turn) - cy * Math.sin(turn)) * scale;
      const wallY = y + (cx * Math.sin(turn) + cy * Math.cos(turn)) * scale;
      expect(wallY).toBeLessThan(WINDOW.curtain.hemZ);
      expect(wallY).toBeGreaterThan(ROOM.floor);
      expect(wallX).toBeGreaterThan(ROOM.front);
      expect(wallX).toBeLessThan(DESK_EDGES.front);
    }
  });

  it('지도: 도시 핀은 땅 위, 태평양 한가운데는 바다, 카스피해는 땅이 아니다', async () => {
    const { HOME_DOODLE_AT, LAND, MAP, PINS, mapY, millerY, onLand, wrappedMapX } = await import('./graphics/worldMap');
    // 손글씨 동그라미는 한반도(서울 핀 가까이)를 두른다
    expect(onLand(HOME_DOODLE_AT)).toBe(true);
    expect(Math.hypot(HOME_DOODLE_AT[0] - PINS[0].at[0], HOME_DOODLE_AT[1] - PINS[0].at[1])).toBeLessThan(3);
    for (const pin of PINS) {
      expect(onLand(pin.at), pin.name).toBe(true);
      expect(wrappedMapX(pin.at[0])).toBeGreaterThanOrEqual(0);
      expect(wrappedMapX(pin.at[0])).toBeLessThan(1);
      expect(mapY(pin.at[1])).toBeGreaterThan(0);
      expect(mapY(pin.at[1])).toBeLessThan(1);
    }
    expect(onLand([20, 0])).toBe(true);
    expect(onLand([-150, 0])).toBe(false);
    expect(onLand([-30, 30])).toBe(false);
    expect(onLand([51, 42])).toBe(false);
    // 모든 땅은 지도 띠(위도 범위) 안에 보이는 점이 있다 (그린란드 북쪽 끝처럼 띠 밖은 잘린다)
    for (const shape of LAND) {
      expect(shape.points.length, shape.name).toBeGreaterThanOrEqual(3);
      expect(shape.points.some(([, lat]) => lat >= MAP.latitude[0] && lat <= MAP.latitude[1]), shape.name).toBe(true);
    }
    expect(millerY(60)).toBeGreaterThan(millerY(30));
    expect(millerY(-30)).toBeCloseTo(-millerY(30), 6);
  });

  it('방문자 핀: 시간대 이름으로 대표 도시를 고르고, 모르는 시간대면 핀이 없다', async () => {
    const { MAP, mapY, visitorPlace, wrappedMapX } = await import('./graphics/worldMap');
    expect(visitorPlace('Asia/Seoul')).toEqual({ name: 'SEOUL', at: [127, 37.5] });
    expect(visitorPlace('America/Los_Angeles')?.name).toBe('LOS ANGELES');
    expect(visitorPlace('Etc/UTC')).toBeNull();
    expect(visitorPlace(undefined)).toBeNull();
    // 표의 모든 도시가 지도 띠 안에 든다
    for (const zone of Intl.supportedValuesOf('timeZone')) {
      const place = visitorPlace(zone);
      if (!place) continue;
      expect(place.name, zone).toMatch(/^[A-Z .]+$/);
      expect(place.at[1], zone).toBeGreaterThan(MAP.latitude[0]);
      expect(place.at[1], zone).toBeLessThan(MAP.latitude[1]);
      expect(wrappedMapX(place.at[0]), zone).toBeGreaterThanOrEqual(0);
      expect(wrappedMapX(place.at[0]), zone).toBeLessThan(1);
      expect(mapY(place.at[1]), zone).toBeGreaterThan(0);
    }
  });

  it('찢긴 가장자리는 정해진 깊이 안이고 지도 틀까지 찢기지 않는다', async () => {
    const { WORLD_MAP_POSTER: POSTER, tearDepth, worldMapRect } = await import('./graphics/deskWorldMap');
    const [W, H] = POSTER.canvas;
    let least = Infinity;
    let most = 0;
    for (let i = 0; i <= 400; i++) {
      for (const [x, y] of [[(i / 400) * W, 0], [(i / 400) * W, H - 1], [0, (i / 400) * H], [W - 1, (i / 400) * H]]) {
        const depth = tearDepth(x, y);
        least = Math.min(least, depth);
        most = Math.max(most, depth);
      }
    }
    expect(least).toBeGreaterThanOrEqual(POSTER.tear.min);
    expect(most).toBeLessThanOrEqual(POSTER.tear.max);
    // 들쭉날쭉하다 (한 줄로 곧게 잘리지 않는다)
    expect(most - least).toBeGreaterThan(15);
    const rect = worldMapRect();
    // 찢긴 끝의 섬유(3px)까지 지도 틀 바깥이다 (해진 띠는 틀 가장자리를 조금 물들여도 된다)
    expect(POSTER.tear.max + 3).toBeLessThan(Math.min(rect.x, rect.y));
  });

  it('둘레 소품: 꼬마전구 줄은 커튼 끝단 아래, 사진은 방문자 꼬리표 자리 위, 종이 속으로 파묻히지 않는다', async () => {
    const { WORLD_MAP_POSTER: POSTER, worldMapLift } = await import('./graphics/deskWorldMap');
    const { DECOR, bulbSpots, photoCorners, wireAt } = await import('./graphics/deskWorldMapDecor');
    const [, y, turn, scale] = DESK_LAYOUT.objects.find((o) => o.kind === 'worldMap')!.spot;
    const wallHeight = ([px, py]: readonly [number, number]) => y + (px * Math.sin(turn) + py * Math.cos(turn)) * scale;
    // 가장 높은 곳: 압정과 집게 윗끝
    const tops: [number, number][] = [...DECOR.anchors.map(([ax, ay]) => [ax, ay + 0.05] as [number, number]), ...DECOR.photos.map((p) => [p.x, wireAt(p.x).y + DECOR.clip.above] as [number, number])];
    for (const top of tops) expect(wallHeight(top)).toBeLessThan(WINDOW.curtain.hemZ);
    // 사진 아래 끝은 꼬리표가 피하는 위쪽 띠 안이다 (그 띠 아래 지도 글자를 덮지 않는다)
    const clearLine = POSTER.height / 2 - (POSTER.clearTop / POSTER.canvas[1]) * POSTER.height;
    DECOR.photos.forEach((_, i) => {
      for (const [, cy] of photoCorners(i)) expect(cy, `photo ${i}`).toBeGreaterThan(clearLine);
    });
    // 종이 위에 걸친 사진·비행기표·전구는 부푼 종이보다 앞에 있다
    const lift = (px: number, py: number) => {
      const u = px / POSTER.width + 0.5;
      const v = py / POSTER.height + 0.5;
      return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? worldMapLift(u, v) : 0;
    };
    DECOR.photos.forEach((_, i) => {
      for (const [cx, cy] of photoCorners(i)) expect(DECOR.photo.z).toBeGreaterThan(lift(cx, cy) + 0.01);
    });
    const { ticket } = DECOR;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const dx = (sx * ticket.width) / 2;
        const dy = (sy * ticket.height) / 2;
        const tx = ticket.at[0] + dx * Math.cos(ticket.turn) - dy * Math.sin(ticket.turn);
        const ty = ticket.at[1] + dx * Math.sin(ticket.turn) + dy * Math.cos(ticket.turn);
        expect(ticket.z).toBeGreaterThan(lift(tx, ty) + 0.005);
      }
    }
    const bulbs = bulbSpots();
    expect(bulbs).toHaveLength(DECOR.bulb.perSpan * 2);
    for (const b of bulbs) expect(b.z - DECOR.bulb.radius).toBeGreaterThan(lift(b.x, b.y) - 0.005);
  });

  it('둘레 소품은 그림 한 장의 제 칸 안 uv만 쓴다', async () => {
    const { decorGeometry, DECOR, DECOR_CELLS } = await import('./graphics/deskWorldMapDecor');
    const geometry = decorGeometry();
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
    geometry.dispose();
    // 칸끼리 겹치지 않고 그림 안이다
    const cells = [...DECOR_CELLS.photos, DECOR_CELLS.ticket, DECOR_CELLS.clip, DECOR_CELLS.wire];
    for (const a of cells) {
      expect(a.x + a.w).toBeLessThanOrEqual(DECOR.atlas[0]);
      expect(a.y + a.h).toBeLessThanOrEqual(DECOR.atlas[1]);
      for (const b of cells) {
        if (a === b) continue;
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    }
  });
});

describe('모니터 위 태엽 양철 로봇', () => {
  /** 로봇 제 좌표 점 (미터) → 주인공 모니터 그룹 좌표 (미터) */
  const toMonitor = async (p: readonly number[]) => {
    const { MONITOR } = await import('./graphics/deskMonitor');
    const { ROBOT } = await import('./graphics/deskRobot');
    const [sx, sy, sturn, sscale, slift] = DESK_LAYOUT.objects.find((o) => o.kind === 'robot')!.spot;
    const k = ROBOT.scale * sscale;
    const x = sx + (p[0] * Math.cos(sturn) - p[1] * Math.sin(sturn)) * k;
    const y = sy + (p[0] * Math.sin(sturn) + p[1] * Math.cos(sturn)) * k;
    const z = slift + p[2] * k;
    const [mx, my, turn, scale, lift] = DESK_LAYOUT.objects.find((o) => o.id === 'monitor')!.spot;
    const dx = x - mx;
    const dy = y - my;
    const m = 1 / (MONITOR.scale * scale);
    return { x: (dx * Math.cos(turn) + dy * Math.sin(turn)) * m, y: (-dx * Math.sin(turn) + dy * Math.cos(turn)) * m, z: (z - lift) * m };
  };

  it('두 발의 네 귀가 모니터 뒤 몸통 윗면 안에 있고 바닥이 윗면 높이에 닿는다', async () => {
    const { MONITOR_TOP } = await import('./graphics/deskMonitor');
    const { robotFootprint } = await import('./graphics/deskRobot');
    const { front, back } = MONITOR_TOP;
    const foot = robotFootprint();
    for (const q of [-1, 1].flatMap((ax) => [foot.front, foot.back].map((y) => [ax * foot.halfWidth, y, 0]))) {
      const p = await toMonitor(q);
      const t = Math.min(Math.max((p.y - front.y) / (back.y - front.y), 0), 1);
      expect(p.y).toBeGreaterThan(front.y);
      expect(p.y).toBeLessThan(back.y);
      expect(Math.abs(p.x)).toBeLessThan(front.halfWidth + (back.halfWidth - front.halfWidth) * t);
    }
    const bottom = await toMonitor([0, 0, 0]);
    expect(Math.abs(bottom.z - (front.z + back.z) / 2)).toBeLessThan(0.01);
  });

  it('몸통·팔·열쇠가 바닥 위, 두 발 너비 안팎에 들고 키는 장난감 크기로 10cm 안이다 (모델 미터, 키우기 전)', async () => {
    const { robotBodyGeometry, robotArmsGeometry, robotKeyGeometry, robotLevels, shoulderPivot, keyPivot } = await import('./graphics/deskRobot');
    expect(robotLevels().top).toBeLessThanOrEqual(0.1);
    const parts = [
      [robotBodyGeometry(), [0, 0, 0]],
      [robotArmsGeometry(), shoulderPivot()],
      [robotKeyGeometry(), keyPivot()],
    ] as const;
    for (const [geometry, at] of parts) {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      expect(box.min.z + at[2]).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.z + at[2]).toBeLessThanOrEqual(0.1);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(0.035);
      expect(Math.max(-box.min.y, box.max.y) + Math.abs(at[1])).toBeLessThan(0.03);
    }
  });

  it('빛나는 눈동자 둘이 은색 눈 테 안, 얼굴판 앞에 있다 (2026-12-13 사용자 요청)', async () => {
    const { ROBOT, robotEyesGeometry, robotLevels } = await import('./graphics/deskRobot');
    const geometry = robotEyesGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const { head, eyes } = ROBOT;
    const headZ = robotLevels().headBottom + head.height / 2;
    // 눈 테(반지름 5.2mm) 안
    expect(eyes.radius).toBeLessThan(0.0052);
    expect(box.max.x).toBeCloseTo(eyes.x + eyes.radius, 4);
    expect(box.min.x).toBeCloseTo(-eyes.x - eyes.radius, 4);
    expect(box.max.z).toBeCloseTo(headZ + eyes.up + eyes.radius, 4);
    // 얼굴판(앞면 −y) 앞으로 나와 보인다
    expect(box.min.y).toBeLessThan(-head.depth / 2 - 0.0012);
  });

  it('메인 카메라에서 머리와 안테나가 제목 그림 가운데(글자 덩이)보다 위, 제목 그림과 화면 안에 들어 글자를 가린다 (2026-12-13 사용자 요청)', async () => {
    const { PerspectiveCamera, Vector3, Matrix4 } = await import('three');
    const { ROBOT, robotLevels } = await import('./graphics/deskRobot');
    const { titleCardRect } = await import('../../../lib/shading/post/passes/titleCard/params');
    const { TITLE_CARD_LOOK } = await import('../../../lib/titleCard/drawTitleCard');
    const { BODY, MODEL_SCALE, POSE } = await import('./layout');
    const tuning = (await import('./tuning.json')).default as { titleCard: { width: number; top: number; offsetX: number } };
    const layout = (await import('./layout.json')).default as { camera: { fovY: number; position: number[]; target: number[] } };
    const tilt = new Matrix4().makeRotationX(-POSE.tiltX);
    const camera = new PerspectiveCamera(layout.camera.fovY, 4 / 3, 0.1, 100);
    camera.up.set(0, 0, 1).applyMatrix4(tilt);
    camera.position.set(layout.camera.position[0], layout.camera.position[1], layout.camera.position[2]);
    camera.lookAt(layout.camera.target[0], layout.camera.target[1], layout.camera.target[2]);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const floorZ = -BODY.depth * MODEL_SCALE - 0.002;
    const [sx, sy, sturn, sscale, slift] = DESK_LAYOUT.objects.find((o) => o.kind === 'robot')!.spot;
    const k = ROBOT.scale * sscale;
    /** 로봇 제 좌표 점 (모델 미터) → 화면 uv (아래 왼쪽 원점) */
    const screen = (x: number, z: number) => {
      const p = new Vector3(sx + x * k * Math.cos(sturn), sy + x * k * Math.sin(sturn), floorZ + slift + z * k).applyMatrix4(tilt).project(camera);
      return [(p.x + 1) / 2, (p.y + 1) / 2];
    };
    const [left, bottom, width, height] = titleCardRect(tuning.titleCard, 4 / 3, TITLE_CARD_LOOK.width / TITLE_CARD_LOOK.height);
    const { headBottom, headTop, top } = robotLevels();
    for (const [x, z] of [[0, (headBottom + headTop) / 2], [0, top], [-ROBOT.head.width / 2, headTop], [ROBOT.head.width / 2, headTop]]) {
      const [u, v] = screen(x, z);
      expect(u).toBeGreaterThan(left);
      expect(u).toBeLessThan(Math.min(left + width, 1));
      // 제목 글자 덩이는 그림 세로 가운데에 놓인다 (`drawTitleCard.ts`)
      expect(v).toBeGreaterThan(bottom + height / 2);
      expect(v).toBeLessThan(Math.min(bottom + height, 1));
    }
  });

  it('걷기는 시각만으로 정해지고, 쉬는 동안은 똑바로 서며 열쇠가 멈춘다', async () => {
    const { robotPose, ROBOT } = await import('./graphics/deskRobot');
    const { period, active, roll, arms } = ROBOT.walk;
    expect(robotPose(1.3)).toEqual(robotPose(1.3));
    const rest = robotPose(period - 1);
    expect(rest.roll).toBeCloseTo(0, 9);
    expect(rest.arms).toBeCloseTo(0, 9);
    expect(rest.hop).toBeCloseTo(0, 9);
    expect(robotPose(period - 0.5).key).toBeCloseTo(rest.key, 9);
    // 걷는 동안은 뒤뚱이고 팔을 흔들며, 각은 정한 크기를 넘지 않는다
    let most = 0;
    let swing = 0;
    let last = robotPose(0).key;
    for (let t = 0; t < period * 2; t += 0.01) {
      const p = robotPose(t);
      most = Math.max(most, Math.abs(p.roll));
      swing = Math.max(swing, Math.abs(p.arms));
      expect(p.key).toBeLessThanOrEqual(last + 1e-9);
      last = p.key;
    }
    expect(most).toBeGreaterThan(roll * 0.8);
    expect(most).toBeLessThanOrEqual(roll);
    expect(swing).toBeLessThanOrEqual(arms);
    expect(robotPose(period + active / 2).roll).toBeCloseTo(robotPose(active / 2).roll, 9);
  });
});

describe('왼쪽 모니터 위 공 모양 웹캠', () => {
  /** 웹캠 제 좌표 점 (미터) → 왼쪽 모니터 그룹 좌표 (미터) */
  const toMonitor = async (p: readonly number[]) => {
    const { MONITOR } = await import('./graphics/deskMonitor');
    const { WEBCAM } = await import('./graphics/deskWebcam');
    const [sx, sy, sturn, sscale, slift] = DESK_LAYOUT.objects.find((o) => o.id === 'webcam')!.spot;
    const k = WEBCAM.scale * sscale;
    const x = sx + (p[0] * Math.cos(sturn) - p[1] * Math.sin(sturn)) * k;
    const y = sy + (p[0] * Math.sin(sturn) + p[1] * Math.cos(sturn)) * k;
    const z = slift + p[2] * k;
    const [mx, my, turn, scale, lift = 0] = DESK_LAYOUT.objects.find((o) => o.id === 'monitor2')!.spot;
    const dx = x - mx;
    const dy = y - my;
    const m = 1 / (MONITOR.scale * scale);
    return { x: (dx * Math.cos(turn) + dy * Math.sin(turn)) * m, y: (-dx * Math.sin(turn) + dy * Math.cos(turn)) * m, z: (z - lift) * m };
  };

  it('몸통은 받침 바닥(z 0)에서 서고 키 약 8cm, 렌즈 쪽(−y)이 앞이며 삼각형이 적다', async () => {
    const { WEBCAM, webcamGeometry, webcamHeight, ledPosition } = await import('./graphics/deskWebcam');
    const geometry = webcamGeometry();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    // 바닥 아래로 내려간 것은 모니터 몸통 뒤 끝을 넘어 처진 줄뿐이다
    expect(box.max.z).toBeCloseTo(webcamHeight(), 3);
    // 15cm 안이면 링 포스터를 가리지 않는다
    expect(webcamHeight()).toBeLessThan(0.1);
    // 받침 옆으로 나온 것은 줄뿐이고, 줄은 모니터 윗면에 눕는다
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      expect(Number.isFinite(x + y + z)).toBe(true);
      if (Math.hypot(x, y) > WEBCAM.base.bottom + 1e-4 && z < WEBCAM.base.height + 1e-4) expect(y).toBeGreaterThan(0);
      if (z < -1e-4) expect(y).toBeGreaterThan(WEBCAM.cable.length);
    }
    // 표시등은 앞쪽, 공 가운데보다 위
    const led = ledPosition();
    expect(led.y).toBeLessThan(-WEBCAM.ball * 0.8);
    expect(led.x).toBeGreaterThan(0);
    expect(position.count / 3).toBeLessThan(3000);
    geometry.dispose();
  });

  it('받침과 줄이 왼쪽 모니터 뒤 몸통 윗면 안에 있고 바닥이 윗면 높이에 닿는다', async () => {
    const { MONITOR_TOP } = await import('./graphics/deskMonitor');
    const { WEBCAM } = await import('./graphics/deskWebcam');
    const { front, back } = MONITOR_TOP;
    const r = WEBCAM.base.bottom;
    const rim = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2) * r, Math.sin((i / 16) * Math.PI * 2) * r, 0]);
    const cableEnd = [0, WEBCAM.cable.length, 0];
    for (const q of [...rim, cableEnd]) {
      const p = await toMonitor(q);
      const t = Math.min(Math.max((p.y - front.y) / (back.y - front.y), 0), 1);
      expect(p.y).toBeGreaterThan(front.y);
      expect(p.y).toBeLessThan(back.y);
      expect(Math.abs(p.x)).toBeLessThan(front.halfWidth + (back.halfWidth - front.halfWidth) * t);
    }
    // 줄이 처지기 시작하는 곳은 몸통 윗면 뒤 끝을 넘는다
    expect((await toMonitor([-0.008, WEBCAM.cable.length + 0.03, 0])).y).toBeGreaterThan(back.y);
    const bottom = await toMonitor([0, 0, 0]);
    const t = (bottom.y - front.y) / (back.y - front.y);
    expect(Math.abs(bottom.z - (front.z + (back.z - front.z) * t))).toBeLessThan(0.005);
  });

  it('표시등은 늘 켜 있다가 주기마다 두 번 짧게 어두워진다', async () => {
    const { WEBCAM, ledLevel } = await import('./graphics/deskWebcam');
    const { period, off, gap, dim } = WEBCAM.blink;
    const steps = 2000;
    let dark = 0;
    let falls = 0;
    let last = ledLevel(-1e-3);
    for (let i = 0; i < steps; i++) {
      const level = ledLevel((i / steps) * period);
      if (level < 1) dark++;
      if (level < 1 && last === 1) falls++;
      last = level;
    }
    expect(falls).toBe(2);
    expect(dark / steps).toBeCloseTo((2 * off) / period, 2);
    expect(ledLevel(off / 2)).toBe(dim);
    expect(ledLevel((off + gap) / 2)).toBe(1);
    expect(ledLevel(period / 2)).toBe(1);
  });
});

describe('왼쪽 모니터 로파이 반복 그림', () => {
  it('시각을 GIF처럼 장 번호로 나누고 한 바퀴마다 처음으로 돌아간다', async () => {
    const { LOFI, lofiFrame } = await import('./graphics/lofiLoop');
    expect(lofiFrame(0)).toBe(0);
    expect(lofiFrame(1 / LOFI.fps)).toBe(1);
    expect(lofiFrame(LOFI.frames / LOFI.fps)).toBe(0);
    expect(lofiFrame(-1 / LOFI.fps)).toBe(LOFI.frames - 1);
    for (let t = 0; t < 20; t += 0.37) {
      const f = lofiFrame(t);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(LOFI.frames);
    }
    expect(LOFI.size[0] / LOFI.size[1]).toBeCloseTo(4 / 3, 6);
  });

  it('빗방울은 창 안쪽 0~1에 있고, 한 바퀴 뒤 같은 자리로 이어진다', async () => {
    const { LOFI, dropPositions } = await import('./graphics/lofiLoop');
    const first = dropPositions(0);
    expect(first).toHaveLength(LOFI.drops);
    expect(dropPositions(LOFI.frames)).toEqual(first);
    for (let f = 0; f < LOFI.frames; f++) {
      for (const d of dropPositions(f)) {
        expect(d.x).toBeGreaterThanOrEqual(0);
        expect(d.x).toBeLessThan(1);
        expect(d.y).toBeGreaterThanOrEqual(0);
        expect(d.y).toBeLessThan(1);
      }
    }
    // 장마다 떨어진다 (같은 장이 두 번 이어지지 않는다)
    expect(dropPositions(1)).not.toEqual(first);
  });

  it('포인터: 책상 마우스를 끈 범위 테두리가 화면 가장자리에 닿고, 놓인 자리는 가운데다', async () => {
    const { MOUSE, slideToScreen } = await import('./graphics/deskMouse');
    const { left, right, front, back } = MOUSE.slide;
    expect(slideToScreen(0, 0)).toEqual([0, 0]);
    expect(slideToScreen(-left, 0)[0]).toBeCloseTo(-1, 6);
    expect(slideToScreen(right, 0)[0]).toBeCloseTo(1, 6);
    // 앞(손바닥 쪽)으로 당기면 포인터가 내려가고, 뒤로 밀면 올라간다
    expect(slideToScreen(0, -front)[1]).toBeCloseTo(-1, 6);
    expect(slideToScreen(0, back)[1]).toBeCloseTo(1, 6);
    // 범위 밖으로 끌어도 −1~1 안이고, 대각선 테두리는 화면 모서리다
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      const [u, v] = slideToScreen(Math.cos(a) * 9, Math.sin(a) * 9);
      expect(Math.max(Math.abs(u), Math.abs(v))).toBeCloseTo(1, 6);
    }
    const [u, v] = slideToScreen(-left * 5, back * 5);
    expect(u).toBeCloseTo(-1, 6);
    expect(v).toBeCloseTo(1, 6);
  });

  it('포인터: 실제 포인터를 화면에 올린 자리에서 책상 마우스 자리로 되돌려도 같은 화면 자리다', async () => {
    const { MOUSE, clampSlide, screenToSlide, slideToScreen } = await import('./graphics/deskMouse');
    expect(screenToSlide(0, 0)).toEqual([0, 0]);
    expect(screenToSlide(-1, 0)[0]).toBeCloseTo(-MOUSE.slide.left, 6);
    expect(screenToSlide(0, 1)[1]).toBeCloseTo(MOUSE.slide.back, 6);
    for (let u = -1; u <= 1.0001; u += 0.25) {
      for (let v = -1; v <= 1.0001; v += 0.25) {
        const [x, y] = screenToSlide(u, v);
        // 범위 안이다
        const [cx, cy] = clampSlide(x, y);
        expect(cx).toBeCloseTo(x, 6);
        expect(cy).toBeCloseTo(y, 6);
        const [bu, bv] = slideToScreen(x, y);
        expect(bu).toBeCloseTo(u, 6);
        expect(bv).toBeCloseTo(v, 6);
      }
    }
  });

  it('머그: 포인터로 집어 옮기고, 공중에서 놓으면 중력으로 떨어져 창턱이나 방 바닥에 내려앉는다', async () => {
    const { LOFI, LOFI_PLAY, createLofiPlay, mugLanding } = await import('./graphics/lofiLoop');
    const { sill } = LOFI.window;
    const play = createLofiPlay();
    expect(play.mug.y).toBe(sill);
    // 머그 밖에서 누르면 집지 않는다
    expect(play.press(true)).toBe(false);
    play.press(false);
    // 머그 몸통 가운데를 집어 위로 들어 올린다
    play.point(play.mug.x + 4, play.mug.y - 4);
    expect(play.press(true)).toBe(true);
    expect(play.held).toBe(true);
    play.point(play.pointer.x - 20, play.pointer.y - 40);
    expect(play.mug.y).toBeCloseTo(sill - 40, 6);
    // 창턱 위 공중에서 놓으면 창턱까지 떨어진다
    play.press(false);
    expect(play.falling).toBe(true);
    let t = 0;
    let lowest = 0;
    while (play.falling && t < 5) {
      play.step(1 / 60);
      lowest = Math.max(lowest, play.mug.y);
      t += 1 / 60;
    }
    expect(play.falling).toBe(false);
    expect(play.mug.y).toBe(sill);
    expect(lowest).toBeLessThanOrEqual(sill);
    // 창턱 아래로 끌어 놓으면 방 바닥까지 떨어진다 (움직임 줄이기면 바로)
    play.point(play.mug.x + 4, play.mug.y - 4);
    play.press(true);
    play.point(play.pointer.x, sill + 12);
    expect(mugLanding(play.mug.x, play.mug.y)).toBe(LOFI_PLAY.floor);
    play.press(false);
    expect(play.step(0.016, true)).toBe(true);
    expect(play.mug.y).toBe(LOFI_PLAY.floor);
    expect(play.falling).toBe(false);
    // 바닥에 놓인 머그는 다시 집을 수 있고, 끄는 동안 화면 밖으로 나가지 않는다
    play.point(play.mug.x + 4, play.mug.y - 4);
    expect(play.press(true)).toBe(true);
    play.point(-50, -50);
    const [width] = LOFI.size;
    expect(play.mug.x).toBeGreaterThanOrEqual(0);
    expect(play.mug.y).toBeGreaterThan(LOFI_PLAY.mug.height);
    play.point(500, 500);
    expect(play.mug.x + LOFI_PLAY.mug.reach).toBeLessThanOrEqual(width);
    expect(play.mug.y).toBeLessThanOrEqual(LOFI_PLAY.floor);
    // 방 바닥은 캔버스 안, 창턱 아래다
    expect(LOFI_PLAY.floor).toBeGreaterThan(sill + 9);
    expect(LOFI_PLAY.floor).toBeLessThan(LOFI.size[1]);
  });
});

describe('포스트잇 더미', () => {
  const spotOf = (id: string) => DESK_LAYOUT.objects.find((o) => o.id === id)!.spot;
  /** 그룹 좌표 점 → 책상 판 */
  const toDesk = (p: { x: number; y: number }) => {
    const [cx, cy, turn, scale] = spotOf('stickyPads');
    return { x: cx + scale * (Math.cos(turn) * p.x - Math.sin(turn) * p.y), y: cy + scale * (Math.sin(turn) * p.x + Math.cos(turn) * p.y) };
  };
  /** 책상 판 점 → 놓인 물건 제 좌표 (크기로 나눈다) */
  const toLocal = (id: string, x: number, y: number) => {
    const [ox, oy, turn, scale] = spotOf(id);
    const dx = (x - ox) / scale;
    const dy = (y - oy) / scale;
    return { x: Math.cos(turn) * dx + Math.sin(turn) * dy, y: -Math.sin(turn) * dx + Math.cos(turn) * dy };
  };
  /** 묶음마다 네 귀퉁이와 변 가운데 (책상 판) */
  const outline = async () => {
    const { stickyPadLayers } = await import('./graphics/deskStickyPads');
    return stickyPadLayers().flatMap(({ corners }) =>
      corners.flatMap((p, i) => {
        const q = corners[(i + 1) % corners.length];
        return [toDesk(p), toDesk({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })];
      }),
    );
  };

  it('묶음 셋을 아래부터 쌓은 한 메시(삼각형 36개)이고 바닥이 z 0에 닿으며, 위 묶음은 아래 묶음 윗면 안에 놓인다', async () => {
    const { STICKY_PADS, stickyPadsGeometry, stickyPadLayers } = await import('./graphics/deskStickyPads');
    const geometry = stickyPadsGeometry();
    expect(geometry.attribute('position').count / 3).toBe(36);
    expect(geometry.boundingBox.min.z).toBeCloseTo(0, 6);
    const layers = stickyPadLayers();
    expect(geometry.boundingBox.max.z).toBeCloseTo(layers[layers.length - 1].top, 6);
    // 높이 약 2.9cm
    expect(layers[layers.length - 1].top * 9).toBeCloseTo(2.9, 1);
    // 위 묶음의 가운데가 바로 아래 묶음 윗면 안 (넘어지지 않는다)
    STICKY_PADS.pads.slice(1).forEach((p, i) => {
      const below = STICKY_PADS.pads[i];
      const dx = p.at[0] - below.at[0];
      const dy = p.at[1] - below.at[1];
      const u = Math.cos(below.turn) * dx + Math.sin(below.turn) * dy;
      const v = -Math.sin(below.turn) * dx + Math.cos(below.turn) * dy;
      expect(Math.max(Math.abs(u), Math.abs(v))).toBeLessThan(below.size / 4);
    });
  });

  it('낙서는 지어낸 것이고 메일·전화번호가 없다', async () => {
    const { PAD_DOODLE } = await import('./graphics/deskStickyPads');
    const all = [PAD_DOODLE.title, ...PAD_DOODLE.lines].join('\n');
    expect(all).not.toMatch(/@/);
    expect(all).not.toMatch(/\d{3,}/);
  });

  it('배치 파일 자리에서 책상 앞 끝 안·장패드 위에 있고, 게임기·물컵·마우스·스마트폰·명함꽂이·멀티탭에 닿지 않는다', async () => {
    const { GLASS } = await import('./graphics/deskGlass');
    const { MOUSE } = await import('./graphics/deskMouse');
    const { PHONE } = await import('./graphics/deskPhone');
    const { POWER_STRIP } = await import('./graphics/deskPowerStrip');
    const { businessCardFootprint } = await import('./graphics/deskBusinessCard');
    const { onMat } = await import('./graphics/deskObjects');
    const [sx, sy] = spotOf('stickyPads');
    expect(onMat(sx, sy, spotOf('deskMat'))).toBe(true);
    const card = businessCardFootprint();
    const margin = 0.05;
    const handheld = { hw: (BODY.width * MODEL_SCALE) / 2, hd: (BODY.height * MODEL_SCALE) / 2 };
    for (const { x, y } of await outline()) {
      const where = `${x.toFixed(2)} ${y.toFixed(2)}`;
      expect(x, where).toBeGreaterThan(DESK_EDGES.left);
      expect(x, where).toBeLessThan(DESK_EDGES.right);
      expect(y, where).toBeGreaterThan(DESK_EDGES.front + margin);
      const h = toLocal('handheld', x, y);
      expect(Math.abs(h.x) < handheld.hw + margin && Math.abs(h.y) < handheld.hd + margin, `handheld ${where}`).toBe(false);
      const g = toLocal('glass', x, y);
      expect(Math.hypot(g.x, g.y), `glass ${where}`).toBeGreaterThan(GLASS.topRadius + margin);
      const m = toLocal('mouse', x, y);
      expect(Math.abs(m.x) < MOUSE.halfWidth * 1.3 + margin && Math.abs(m.y) < MOUSE.halfLength + margin, `mouse ${where}`).toBe(false);
      const p = toLocal('phone', x, y);
      expect(Math.abs(p.x) < PHONE.width / 2 + margin && Math.abs(p.y) < PHONE.length / 2 + margin, `phone ${where}`).toBe(false);
      const c = toLocal('businessCard', x, y);
      const inCard = c.x > Math.min(...card.map((q) => q.x)) - margin && c.x < Math.max(...card.map((q) => q.x)) + margin && c.y > Math.min(...card.map((q) => q.y)) - margin && c.y < Math.max(...card.map((q) => q.y)) + margin;
      expect(inCard, `businessCard ${where}`).toBe(false);
      const s = toLocal('powerStrip', x, y);
      expect(Math.abs(s.x) < POWER_STRIP.strip.length / 2 + 0.6 && Math.abs(s.y) < POWER_STRIP.strip.width / 2 + 0.3, `powerStrip ${where}`).toBe(false);
    }
  });

  it('메인 카메라 화면 안에 보인다', async () => {
    const { PerspectiveCamera, Vector3: V } = await import('three');
    const { POSE } = await import('./layout');
    const { stickyPadLayers } = await import('./graphics/deskStickyPads');
    const { camera: c } = LAYOUT_DATA as { camera: { fovY: number; position: number[]; target: number[] } };
    const camera = new PerspectiveCamera(c.fovY, 16 / 9, 0.1, 200);
    camera.position.set(c.position[0], c.position[1], c.position[2]);
    camera.lookAt(c.target[0], c.target[1], c.target[2]);
    camera.updateMatrixWorld();
    const floorZ = -BODY.depth * MODEL_SCALE - 0.002;
    const top = stickyPadLayers().at(-1)!;
    for (const corner of top.corners) {
      const d = toDesk(corner);
      // 책상 판 → 월드 (뿌리는 x축으로 −tiltX 돌았다)
      const z = floorZ + top.top;
      const world = new V(d.x, d.y * Math.cos(POSE.tiltX) + z * Math.sin(POSE.tiltX), -d.y * Math.sin(POSE.tiltX) + z * Math.cos(POSE.tiltX));
      const ndc = world.project(camera);
      expect(Math.abs(ndc.x), `x ${ndc.x.toFixed(2)}`).toBeLessThan(0.95);
      expect(Math.abs(ndc.y), `y ${ndc.y.toFixed(2)}`).toBeLessThan(0.95);
    }
  });
});

describe('레트로 후처리', () => {
  it('기본 체인 끝에 레트로 열화와 필름 룩이 있고, 주소 retro=off면 뺀다', () => {
    const order = HOME_TUNING.values.post.chain;
    expect(order.slice(-2)).toEqual(['retro', 'filmLook']);
    expect(withoutRetro(order, '')).toEqual(order);
    expect(withoutRetro(order, '?profile&retro=off')).toEqual(['ssao', 'lightShafts', 'titleCard']);
    expect(withoutRetro(order, '?retro=on')).toEqual(order);
  });

  it('주소 post=off면 제목 카드만 남기고 후처리를 모두 뺀다', () => {
    const order = HOME_TUNING.values.post.chain;
    expect(withoutPost(order, '')).toEqual(order);
    expect(withoutPost(order, '?profile&post=off')).toEqual(['titleCard']);
    expect(withoutPost(['ssao', 'retro'], '?post=off')).toEqual([]);
    expect(withoutPost(order, '?post=on')).toEqual(order);
  });
});

describe('톤 매핑', () => {
  it('메인 페이지는 AgX를 쓰고, 끊으면 ACES로 되돌린다', () => {
    expect(HOME_TUNING.values.toneMapping.mapping).toBe('agx');
    const stop = watchToneMapping();
    expect(PBR_TONE.value.x).toBe(TONE_MAPPINGS.agx);
    expect(PBR_TONE.value.y).toBe(HOME_TUNING.values.toneMapping.exposure);
    expect(PBR_TONE_CONTRAST.value).toBe(HOME_TUNING.values.toneMapping.contrast);
    stop();
    expect(PBR_TONE.value.toArray()).toEqual([TONE_MAPPINGS.aces, 1, 1]);
    expect(PBR_TONE_CONTRAST.value).toBe(1);
  });

  it('어두운 쪽 대비를 올려 그늘이 더 가라앉는다 (2026-12-17)', () => {
    expect(HOME_TUNING.values.toneMapping.contrast).toBeGreaterThan(1);
  });
});
