import { expect, it } from 'vitest';
import { tipPosition } from './panelTip';

it('풍선은 패널 옆, 자리가 없으면 줄 아래나 위에 두고 화면을 넘지 않는다', () => {
  const tip = { width: 240, height: 80 };
  const row = (top: number) => ({ left: 5, right: 265, top, bottom: top + 14 });
  expect(tipPosition(row(100), 270, tip, { width: 1280, height: 800 })).toEqual({ left: 276, top: 100 });
  expect(tipPosition(row(780), 270, tip, { width: 1280, height: 800 })).toEqual({ left: 276, top: 714 });
  // 휴대폰
  expect(tipPosition(row(100), 270, tip, { width: 390, height: 760 })).toEqual({ left: 6, top: 120 });
  expect(tipPosition(row(700), 270, tip, { width: 390, height: 760 })).toEqual({ left: 6, top: 614 });
});
