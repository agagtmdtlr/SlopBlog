import { boxStackPicture, type PreviewPicture } from './boxStackPreview';
import { planetPicture, type PlanetPicture } from './planetPreview';

/**
 * 그린 미리 보기 (docs/content/home/drawnPreview.md): `contents.json`의 `"preview": { "draw": "<이름>" }`이면
 * 리소스 그림 대신 코드로 캔버스에 한 번 그려 모니터와 액정에 띄운다. R2 그림이 아직 없는 콘텐츠를 목록에 놓을 때 쓴다.
 * 캔버스는 한 번만 그리고 다시 그리지 않는다 (모니터는 바뀔 때만 다시 그린다).
 * 진짜 장면을 찍어 넣으면(`preview/<콘텐츠>`) `"image"`로 바꾸고 여기서 지운다.
 */

/** 그린 미리 보기 크기: 모니터 화면 타깃(640 × 480)과 같아 늘리지 않는다 */
export const DRAWN_PREVIEW_SIZE = { width: 640, height: 480 };

/** 그림 하나: 크기로 그림 자료를 만들고 캔버스에 칠한다 */
type Painter = (context: CanvasRenderingContext2D, width: number, height: number) => void;
const drawn =
  <P>(make: (width: number, height: number) => P, paint: (context: CanvasRenderingContext2D, picture: P) => void): Painter =>
  (context, width, height) =>
    paint(context, make(width, height));

const PICTURES: Readonly<Record<string, Painter>> = {
  'box-stack': drawn(boxStackPicture, paintBoxStack),
  planet: drawn(planetPicture, paintPlanet),
};

/** 등록된 그린 미리 보기 이름 (테스트가 `contents.json`과 맞춰 본다) */
export const DRAWN_PREVIEW_NAMES: readonly string[] = Object.keys(PICTURES);

const css = (color: readonly number[]) => `rgb(${color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(' ')})`;

/** `name`의 그림을 새 캔버스에 칠해 돌려준다. 모르는 이름이거나 2D 캔버스가 없으면 `null` */
export function drawPreview(name: string): HTMLCanvasElement | null {
  const make = Object.hasOwn(PICTURES, name) ? PICTURES[name] : undefined;
  const canvas = document.createElement('canvas');
  canvas.width = DRAWN_PREVIEW_SIZE.width;
  canvas.height = DRAWN_PREVIEW_SIZE.height;
  const context = canvas.getContext('2d');
  if (!make || !context) return null;
  make(context, canvas.width, canvas.height);
  return canvas;
}

function paintBoxStack(context: CanvasRenderingContext2D, picture: PreviewPicture): void {
  const { width, height, sky, ground } = picture;
  const horizon = Math.min(Math.max(sky.horizon, 0), height);
  const skyFill = context.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  skyFill.addColorStop(0, css(sky.top));
  skyFill.addColorStop(1, css(sky.bottom));
  context.fillStyle = skyFill;
  context.fillRect(0, 0, width, horizon);
  const groundFill = context.createLinearGradient(0, horizon, 0, height);
  groundFill.addColorStop(0, css(ground.far));
  groundFill.addColorStop(1, css(ground.near));
  context.fillStyle = groundFill;
  context.fillRect(0, horizon, width, height - horizon);

  context.lineJoin = 'round';
  context.lineWidth = 1;
  for (const polygon of picture.polygons) {
    context.beginPath();
    polygon.points.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
    context.fillStyle = css(polygon.color);
    context.fill();
    if (polygon.line) {
      context.strokeStyle = css(polygon.line);
      context.stroke();
    }
  }

  const { ball } = picture;
  const [dx, dy] = ball.from;
  // 날아온 쪽으로 바람 줄 세 개
  context.strokeStyle = 'rgb(255 255 255 / 0.75)';
  context.lineWidth = 2;
  context.lineCap = 'round';
  for (const side of [-0.55, 0, 0.55]) {
    const ox = ball.x - dy * side * ball.radius + dx * ball.radius * 1.35;
    const oy = ball.y + dx * side * ball.radius + dy * ball.radius * 1.35;
    const length = ball.radius * (side === 0 ? 2.4 : 1.6);
    context.beginPath();
    context.moveTo(ox, oy);
    context.lineTo(ox + dx * length, oy + dy * length);
    context.stroke();
  }
  context.fillStyle = css(ball.color);
  context.beginPath();
  context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  context.fill();
  // 해 반대쪽(오른쪽 아래) 그늘 초승달
  context.save();
  context.clip();
  context.fillStyle = css(ball.shade);
  context.beginPath();
  context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
  context.arc(ball.x - ball.radius * 0.28, ball.y - ball.radius * 0.3, ball.radius * 0.95, 0, Math.PI * 2, true);
  context.fill();
  context.restore();
}

const alpha = (color: readonly number[], a: number) => `rgb(${color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(' ')} / ${a})`;

/** 작은 행성: 종이 바탕 → 바다 원 → 땅 띠·나무·마을 (원 안) → 보랏빛 그늘 → 가장자리 물감 고임 → 구름 그늘·구름 */
function paintPlanet(context: CanvasRenderingContext2D, picture: PlanetPicture): void {
  const { width, height, look, planet } = picture;
  const { x, y, radius } = planet;
  context.fillStyle = css(look.paper);
  context.fillRect(0, 0, width, height);
  // 행성 아래 옅은 그림자 (종이에 번진 듯)
  context.fillStyle = alpha(look.shade, 0.12);
  context.beginPath();
  context.ellipse(x + radius * 0.08, y + radius * 1.08, radius * 0.75, radius * 0.12, 0, 0, Math.PI * 2);
  context.fill();

  const sea = context.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.1, x, y, radius);
  sea.addColorStop(0, css(look.seaLight));
  sea.addColorStop(1, css(look.seaDeep));
  context.save();
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = sea;
  context.fill();
  context.clip();

  context.lineJoin = 'round';
  for (const land of picture.lands) {
    context.beginPath();
    land.points.forEach(([px, py], i) => (i === 0 ? context.moveTo(px, py) : context.lineTo(px, py)));
    context.closePath();
    context.fillStyle = css(land.color);
    context.fill();
  }
  for (const tree of picture.trees) {
    context.fillStyle = css(tree.kind === 'pine' ? look.pine : look.leaf);
    context.beginPath();
    if (tree.kind === 'pine') {
      context.moveTo(tree.x, tree.y - tree.size * 1.6);
      context.lineTo(tree.x + tree.size * 0.8, tree.y + tree.size * 0.4);
      context.lineTo(tree.x - tree.size * 0.8, tree.y + tree.size * 0.4);
      context.closePath();
    } else {
      context.arc(tree.x, tree.y - tree.size * 0.4, tree.size, 0, Math.PI * 2);
    }
    context.fill();
  }
  for (const house of picture.houses) {
    const s = house.size;
    context.fillStyle = css(look.wall);
    context.fillRect(house.x - s * 0.6, house.y - s * 0.6, s * 1.2, s * 0.6);
    context.fillStyle = css(house.roof);
    context.beginPath();
    context.moveTo(house.x - s * 0.75, house.y - s * 0.6);
    context.lineTo(house.x, house.y - s * 1.15);
    context.lineTo(house.x + s * 0.75, house.y - s * 0.6);
    context.closePath();
    context.fill();
  }
  // 해 반대쪽(오른쪽 아래) 그늘: 보랏빛으로 물든다
  const shade = context.createRadialGradient(x - radius * 0.45, y - radius * 0.5, radius * 0.6, x - radius * 0.2, y - radius * 0.25, radius * 1.45);
  shade.addColorStop(0, alpha(look.shade, 0));
  shade.addColorStop(1, alpha(look.shade, 0.55));
  context.fillStyle = shade;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  context.restore();
  // 가장자리에 물감이 고인 선
  context.strokeStyle = alpha(look.rim, 0.55);
  context.lineWidth = Math.max(1.5, radius * 0.012);
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.stroke();

  for (const cloud of picture.clouds) {
    context.fillStyle = alpha(look.shade, 0.18);
    for (const puff of cloud) {
      context.beginPath();
      context.ellipse(puff.x + puff.rx * 0.25, puff.y + puff.ry * 0.7, puff.rx, puff.ry * 0.8, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = css(look.cloud);
    for (const puff of cloud) {
      context.beginPath();
      context.ellipse(puff.x, puff.y, puff.rx, puff.ry, 0, 0, Math.PI * 2);
      context.fill();
    }
  }
}
