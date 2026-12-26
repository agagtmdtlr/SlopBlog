/**
 * 메인 페이지 목록에 놓는 "벡터 필드 파티클"(`?content=flow-field`)의 그린 미리 보기 (docs/content/home/drawnPreview.md).
 * 회오리 필드의 흐름선을 어두운 배경 위에 빛줄기로 겹쳐 그린다. 메인 페이지는 다른 콘텐츠를 가져오지 않으므로(R5)
 * 필드 식은 여기서 따로 쓴다: 장면의 값이 바뀌어도 이 그림은 따라 바뀌지 않는다.
 */

/** 같은 그림이 나오도록 씨앗이 정해진 난수 */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 화면 좌표(-1..1)의 회오리 필드: 가운데를 돌고 안쪽으로 조금 말려 든다 */
export function swirlField(x: number, y: number): [number, number] {
  const r2 = x * x + y * y + 0.04;
  const swirl = 1 / (0.35 + r2);
  const pull = -0.35 / (0.6 + r2);
  const wobble = 0.25 * Math.sin(3 * y + 1.3);
  return [-y * swirl + x * pull + wobble, x * swirl + y * pull + 0.25 * Math.cos(3 * x)];
}

/** 흐름선 하나의 점들: 시작에서 필드를 따라 `steps`걸음 */
export function streamline(x0: number, y0: number, steps: number, h: number): Array<[number, number, number]> {
  const points: Array<[number, number, number]> = [];
  let x = x0;
  let y = y0;
  for (let i = 0; i < steps; i++) {
    const [vx, vy] = swirlField(x, y);
    const speed = Math.hypot(vx, vy);
    points.push([x, y, speed]);
    // 한 번 반걸음 더 가는 중점법
    const [mx, my] = swirlField(x + vx * h * 0.5, y + vy * h * 0.5);
    x += mx * h;
    y += my * h;
    if (Math.abs(x) > 1.6 || Math.abs(y) > 1.6) break;
  }
  return points;
}

export function paintFlowField(context: CanvasRenderingContext2D, width: number, height: number): void {
  const background = context.createRadialGradient(width * 0.5, height * 0.5, 0, width * 0.5, height * 0.5, width * 0.7);
  background.addColorStop(0, 'rgb(14 20 44)');
  background.addColorStop(1, 'rgb(3 4 12)');
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  const random = mulberry32(20261226);
  const scale = height * 0.5;
  const toScreen = (x: number, y: number): [number, number] => [width * 0.5 + x * scale, height * 0.5 + y * scale];
  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * 1.5;
    const points = streamline(Math.cos(angle) * radius, Math.sin(angle) * radius, 70, 0.045);
    for (let k = 1; k < points.length; k++) {
      const [x0, y0] = toScreen(points[k - 1][0], points[k - 1][1]);
      const [x1, y1] = toScreen(points[k][0], points[k][1]);
      const fade = k / points.length;
      const heat = Math.min(1, points[k][2] / 2.2);
      // 느린 곳은 청록, 빠른 곳은 따뜻한 빛
      const r = Math.round(60 + 195 * heat);
      const g = Math.round(170 + 40 * heat);
      const b = Math.round(255 - 150 * heat);
      context.strokeStyle = `rgb(${r} ${g} ${b} / ${(0.05 + 0.3 * fade).toFixed(3)})`;
      context.lineWidth = 1 + 1.6 * fade;
      context.beginPath();
      context.moveTo(x0, y0);
      context.lineTo(x1, y1);
      context.stroke();
    }
  }
  context.globalCompositeOperation = 'source-over';
}
