import { describe, expect, it } from 'vitest';
import { MONITOR_BUTTONS, monitorButtonAt } from './look/monitor';
import { mouseGrab, mouseNodes } from './look/mouse';
import { startWindowDrag, windowDragTarget } from './touchGestures';

describe('장면 누르기 손짓 (두 길이 함께)', () => {
  it('창 끌기: 짝이 움직이는 화면 방향으로 간 몫만큼 열린다', () => {
    const drag = startWindowDrag(0.2, [100, 50], [20, 50], 320);
    expect(windowDragTarget(drag, -80, 0)).toBeCloseTo(1.2, 9);
    expect(windowDragTarget(drag, 40, 30)).toBeCloseTo(-0.3, 9);
    // 화면에서 거의 겹쳐 보이면 가로로 틀 너비 절반이 끝까지다
    const flat = startWindowDrag(0, [100, 50], [105, 52], 320);
    expect(windowDragTarget(flat, -160, 0)).toBeCloseTo(1, 9);
  });

  it('모니터 케이스를 누른 자리의 아래 띠 버튼', () => {
    for (const button of MONITOR_BUTTONS) expect(monitorButtonAt((button.x[0] + button.x[1]) / 2, -0.03, (button.z[0] + button.z[1]) / 2)).toBe(button.control);
    // 앞면 띠가 아니면 없다
    expect(monitorButtonAt(0.04, 0.1, 0.11)).toBeNull();
    expect(monitorButtonAt(0.3, -0.03, 0.11)).toBeNull();
  });

  it('마우스 끌기: 잡은 높이의 판과 광선이 만나는 곳까지 옮긴다', () => {
    const nodes = mouseNodes();
    nodes.group.updateWorld();
    const grab = mouseGrab(nodes);
    grab.grab([0, 0, 0.5]);
    expect(grab.drag([-0.3, 0.1, 2], [0, 0, -1])).toBe(true);
    expect(nodes.slide.x).toBeCloseTo(-0.3, 6);
    expect(nodes.slide.y).toBeCloseTo(0.1, 6);
    // 판과 나란한 광선은 옮기지 않는다
    expect(grab.drag([0, 0, 2], [1, 0, 0])).toBe(false);
    grab.drop();
    expect(grab.drag([0.5, 0, 2], [0, 0, -1])).toBe(false);
  });
});
