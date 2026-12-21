import { planeGeometry, type Geometry } from '../../../../lib/geometry';
import { Mesh, Node } from '../../../../lib/scene';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { finishMaterial, textureOf } from './studentDesk';
import { worldMapDecorNode } from './worldMapDecor';
import {
  COMPASS_AT,
  EUROPE_REGION,
  HOME_DOODLE_AT,
  LAKES,
  LAND,
  MAP_ASPECT,
  MAP_LABELS,
  PINS,
  browserTimeZone,
  mapX,
  mapY,
  visitorPlace,
  wrappedMapX,
  type LonLat,
  type Region,
  type VisitorPlace,
} from './worldMap';
import { createRandom as random } from '../../../../lib/math/random';
import { newCanvas, FONT_STACKS } from '../../canvasArt';

/**
 * 창문 아래 벽에 붙인 세계 지도 포스터 (2026-12-13 사용자 요청: 창문 아래 벽쪽에 세계 지도와 관련된 포스터).
 * 노을 진 로파이 방에 어울리는 옛 여행 지도 "WORLD MAP" (2026-12-14 사용자 요청: 지금 테마에 어울리게): 아이보리 종이에 태평양이 가운데 오는 지도
 * (저녁빛 청록 바다와 바닷가를 따라 겹겹이 그은 물결선, 겨자·테라코타·모래·올리브 계열의 따뜻한 대륙 색과 옅은 빗금, 경위선, 적도·회귀선 점선,
 * 눈금을 번갈아 칠한 옛 지도 테두리), 서울에서 파리·뉴욕으로 가는 빨간 점선과 핀, 남태평양의 겨자색 나침반,
 * 아래 띠에 70년대풍 줄무늬 노을 해·제목·네 빛깔 줄·축척, 네 귀퉁이 마스킹 테이프.
 * 지도 위쪽에는 꼬마전구 줄과 거기 집게로 단 사진, 오른쪽 끝에 비행기표가 붙는다 (`deskWorldMapDecor.ts`).
 * 글자는 모두 영문이다 (2026-12-13 사용자 요청). 가장자리는 노이즈 맵으로 찢어지고 해졌다 (`tearDepth`, 알파로 잘라 벽이 보인다).
 * 방문자 시간대의 대표 도시에 "YOU ARE HERE" 핀을 꽂는다 (`visitorPlace`, 기기 안에서만 읽고 보내지 않는다).
 * 한국에는 주인이 빨간 사인펜으로 친 손글씨 동그라미와 "I'm here!" 낙서가 있다 (`drawHomeDoodle`).
 * 그림은 모두 캔버스로 그린다 (땅 모양 `worldMap.ts`, 리소스 없음, 지도 그림을 베끼지 않았다).
 *
 * 포스터는 메시 하나(판, 그리기 호출 1, 그림자 없음, 알파 자르기)이고 테이프로 붙인 귀퉁이 사이가 벽에서 살짝 부푼다. 둘레 소품은 메시 둘을 더한다.
 * 자리: 그룹 원점은 포스터 가운데, x는 벽을 따라 오른쪽(방 안에서 벽을 볼 때), y는 위, 앞면은 +z(방 쪽)다.
 * 창 벽 놓이는 곳(`windowWall`, `deskObjects.ts`)이 그룹을 벽 면에 세운다. 월드 1 = 9cm.
 */
export const WORLD_MAP_POSTER = {
  /** 종이 크기 (약 54 × 36cm) */
  width: 6,
  height: 4,
  /** 벽에서 띄운 거리 (벽과 겹쳐 깜빡이지 않게), 가운데가 부푼 만큼 */
  gap: 0.012,
  bulge: 0.035,
  /** 그림 크기 (px, 종이 비율) */
  canvas: [1536, 1024] as const,
  /** 찢어진 가장자리 (px): 종이 끝에서 잘려 나간 깊이 범위, 해져 누렇게 바랜 띠 너비, 알파 자르기 기준 */
  tear: { min: 4, max: 58, worn: 26, alphaTest: 0.5 },
  /** 지도 틀 바깥 옛 지도 테두리 띠 너비 (px) */
  neatline: 10,
  /** 꼬마전구 줄에 집게로 단 사진이 덮는 위쪽 띠 (px, 그림 위 끝부터). 방문자 꼬리표는 이보다 아래에 단다 (`deskWorldMapDecor.ts`) */
  clearTop: 220,
  /** 종이 거칠기, 방 빛(환경 맵) 배율 (창 아래 벽은 창빛이 닿지 않아 벽과 같은 몫보다 조금 더 받는다) */
  roughness: 0.82,
  fill: 1.9,
} as const;

/**
 * 대륙 색 (sRGB). 방의 노을빛·겨자·청록·아이보리와 어울리게 따뜻한 흙빛 몇 가지로만 고른다 (2026-12-14 사용자 요청: 지금 테마에 어울리게).
 * 옛 학교 지도의 파스텔(연보라·연두·분홍)은 노을빛 아래서 따로 놀아 뺐다.
 */
const REGION_COLORS: Readonly<Record<Region, string>> = {
  asia: '#e0b465',
  europe: '#cf9479',
  africa: '#e6c98c',
  northAmerica: '#c4b178',
  southAmerica: '#d98b5f',
  oceania: '#d49b88',
  polar: '#efe5cf',
};
/** 종이, 바다(호두나무빛 갈색: 가장자리 쪽 짙은 색·가운데 밝은 색, 2026-12-14 사용자 요청: 선셋 우드톤), 바닷가 물결선, 먹(갈색), 바닷가 선, 여행 점선 */
const PAPER = '#f1e3c4';
const OCEAN = '#87603f';
const OCEAN_DEEP = '#6c4832';
const OCEAN_LIGHT = '#a77b52';
const WATERLINE = 'rgba(246, 226, 190, 0.45)';
const INK = '#3a2b26';
const COAST = '#5a3f2e';
const ROUTE = '#d9553a';
/** 70년대풍 노을 줄무늬 (겨자, 주황, 테라코타, 자두) */
const SUNSET_STRIPES = ['#e9b54a', '#e3864a', '#c9563f', '#86384a'] as const;

/** 세계 지도 포스터 하나 (scene 노드). 자리는 부르는 쪽이 정한다 (창 벽 위, `deskObjects.ts`) */
export function worldMapNode(): Node {
  const group = new Node('worldMap');
  const material = finishMaterial({
    map: textureOf(drawWorldMapPoster()),
    roughness: WORLD_MAP_POSTER.roughness,
    surface: SURFACE_KINDS.paper,
    boost: 1,
    fill: WORLD_MAP_POSTER.fill,
    alphaTest: WORLD_MAP_POSTER.tear.alphaTest,
  });
  const paper = new Mesh(worldMapGeometry(), material);
  paper.name = 'worldMapPaper';
  paper.castShadow = false;
  group.add(paper);
  group.add(worldMapDecorNode());
  return group;
}

/** 종이 판: 귀퉁이는 벽에 붙고(`gap`) 가운데로 갈수록 `bulge`만큼 부푼다 */
export function worldMapGeometry(): Geometry {
  const geometry = planeGeometry({ width: WORLD_MAP_POSTER.width, height: WORLD_MAP_POSTER.height, widthSegments: 12, heightSegments: 8 });
  const position = geometry.attribute('position');
  for (let i = 0; i < position.count; i++) {
    position.set(i, 2, worldMapLift(position.get(i, 0) / WORLD_MAP_POSTER.width + 0.5, position.get(i, 1) / WORLD_MAP_POSTER.height + 0.5));
  }
  position.markChanged();
  geometry.computeVertexNormals();
  return geometry;
}

/** 종이 (u, v ∈ 0~1) 자리가 벽에서 떨어진 거리: 귀퉁이 테이프 자리는 `gap`, 가운데는 `gap + bulge` */
export function worldMapLift(u: number, v: number): number {
  return WORLD_MAP_POSTER.gap + WORLD_MAP_POSTER.bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
}

/** 지도 틀 (그림 px): 왼쪽 위, 너비, 높이 (지도 비율 `MAP_ASPECT`) */
export function worldMapRect(): { x: number; y: number; width: number; height: number } {
  const [W] = WORLD_MAP_POSTER.canvas;
  const x = 72;
  const width = W - 2 * x;
  return { x, y: 74, width, height: Math.round(width / MAP_ASPECT) };
}

/** 포스터 그림 한 장. `timeZone`의 대표 도시에 방문자 핀을 꽂는다 (기본은 이 브라우저의 시간대) */
export function drawWorldMapPoster(timeZone: string | undefined = browserTimeZone()): HTMLCanvasElement {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const canvas = newCanvas(W, H);
  const g = canvas.getContext('2d')!;
  const rand = random(1996);

  // 종이와 두 줄 테두리 (바깥은 굵게, 안쪽은 겨자색 가는 줄)
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.strokeRect(28, 28, W - 56, H - 56);
  g.strokeStyle = '#b98a3a';
  g.lineWidth = 1.6;
  g.strokeRect(38, 38, W - 76, H - 76);

  const rect = worldMapRect();
  drawMap(g, rect, visitorPlace(timeZone));
  drawTitleBand(g, rect.y + rect.height);
  drawAging(g, rand);
  addGrain(g, rand);
  tearEdges(g);
  drawTape(g, rand);
  return canvas;
}

function drawMap(g: CanvasRenderingContext2D, rect: { x: number; y: number; width: number; height: number }, visitor: VisitorPlace | null): void {
  const { x: left, y: top, width, height } = rect;
  const px = (lon: number, shift = 0) => left + mapX(lon, shift) * width;
  const py = (lat: number) => top + mapY(lat) * height;
  /** 윤곽을 그림 길로 (한 바퀴 옮긴 자리 `shift`) */
  const trace = (points: readonly LonLat[], shift: number) => {
    g.beginPath();
    points.forEach(([lon, lat], i) => (i === 0 ? g.moveTo(px(lon, shift), py(lat)) : g.lineTo(px(lon, shift), py(lat))));
    g.closePath();
  };
  // 이음매(대서양)를 넘는 땅은 한 바퀴 옮겨 한 번 더 그린다. 틀 밖은 자른다
  const shifts = [-1, 0, 1];

  g.save();
  g.beginPath();
  g.rect(left, top, width, height);
  g.clip();
  // 바다: 위아래 끝은 짙고 가운데(적도 쪽)는 밝은 저녁빛 청록
  const sea = g.createLinearGradient(0, top, 0, top + height);
  sea.addColorStop(0, OCEAN_DEEP);
  sea.addColorStop(0.45, OCEAN_LIGHT);
  sea.addColorStop(1, OCEAN_DEEP);
  g.fillStyle = sea;
  g.fillRect(left, top, width, height);

  // 경위선 (30°마다), 적도·회귀선 점선
  g.strokeStyle = 'rgba(40, 24, 14, 0.3)';
  g.lineWidth = 1.2;
  for (let lon = -180; lon <= 360; lon += 30) {
    const x = left + wrappedMapX(lon) * width;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, top + height);
    g.stroke();
  }
  for (let lat = -30; lat <= 60; lat += 30) {
    g.beginPath();
    g.moveTo(left, py(lat));
    g.lineTo(left + width, py(lat));
    g.stroke();
  }
  g.strokeStyle = 'rgba(240, 170, 110, 0.5)';
  g.setLineDash([10, 7]);
  for (const lat of [0, 23.44, -23.44]) {
    g.lineWidth = lat === 0 ? 1.8 : 1.2;
    g.beginPath();
    g.moveTo(left, py(lat));
    g.lineTo(left + width, py(lat));
    g.stroke();
  }
  g.setLineDash([]);

  // 바닷가 물결선 (옛 지도의 water lining): 땅 둘레를 밝은 선·바다색 선으로 번갈아 좁혀 가며 그어 겹겹의 가는 선을 남긴 뒤 땅을 덮는다
  g.lineJoin = 'round';
  for (const ring of WATER_LINES) {
    g.lineWidth = ring + 2.4;
    g.strokeStyle = WATERLINE;
    for (const shape of LAND) for (const shift of shifts) (trace(shape.points, shift), g.stroke());
    g.lineWidth = ring;
    g.strokeStyle = OCEAN;
    for (const shape of LAND) for (const shift of shifts) (trace(shape.points, shift), g.stroke());
  }

  // 땅: 대륙마다 색, 유라시아의 유럽 쪽은 다른 색으로 덧칠, 바닷가 선
  for (const shape of LAND) {
    for (const shift of shifts) {
      trace(shape.points, shift);
      g.fillStyle = REGION_COLORS[shape.region];
      g.fill();
      if (shape.name === '유라시아') {
        g.save();
        g.clip();
        trace(EUROPE_REGION, shift);
        g.fillStyle = REGION_COLORS.europe;
        g.fill();
        g.restore();
        trace(shape.points, shift);
      }
      // 옅은 빗금 (판화 지도처럼): 땅 안만
      g.save();
      g.clip();
      hatch(g, left, top, width, height);
      g.restore();
      trace(shape.points, shift);
      g.strokeStyle = COAST;
      g.lineWidth = 1.6;
      g.stroke();
    }
  }
  for (const lake of LAKES) {
    trace(lake.points, 0);
    g.fillStyle = OCEAN;
    g.fill();
    g.strokeStyle = COAST;
    g.lineWidth = 1.4;
    g.stroke();
  }

  // 서울에서 나가는 여행 점선과 핀
  const at = ([lon, lat]: LonLat) => [left + wrappedMapX(lon) * width, py(lat)] as const;
  const [home, ...away] = PINS.map((pin) => at(pin.at));
  g.strokeStyle = ROUTE;
  g.lineWidth = 3;
  g.setLineDash([2, 9]);
  g.lineCap = 'round';
  for (const [x, y] of away) {
    g.beginPath();
    g.moveTo(home[0], home[1]);
    g.quadraticCurveTo((home[0] + x) / 2, Math.min(home[1], y) - Math.abs(x - home[0]) * 0.22, x, y);
    g.stroke();
  }
  g.setLineDash([]);

  // 대륙·바다 이름 (영문, 자간을 벌린 옛 지도 글씨)
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const label of MAP_LABELS) {
    const [x, y] = at(label.at);
    g.font = label.kind === 'land' ? 'bold 21px Georgia, "Times New Roman", serif' : 'italic 23px Georgia, "Times New Roman", serif';
    g.fillStyle = label.kind === 'land' ? 'rgba(58, 43, 38, 0.72)' : 'rgba(250, 236, 210, 0.85)';
    g.fillText(spaced(label.text), x, y);
  }

  for (const [x, y] of [home, ...away]) drawPin(g, x, y);
  PINS.forEach((pin, i) => drawCityName(g, pin.name, ...[home, ...away][i]));
  const doodle = drawHomeDoodle(g, ...at(HOME_DOODLE_AT));
  if (visitor) drawVisitor(g, visitor, at(visitor.at), rect, [home, ...away, ...doodle]);

  drawCompass(g, ...at(COMPASS_AT), 58);
  g.restore();

  drawNeatline(g, rect);
}

/** 바닷가 물결선 굵기 (px, 바깥부터). 선 사이가 바다색으로 남는다 */
const WATER_LINES = [34, 25, 17, 10] as const;

/** 땅 안 옅은 빗금 (부르는 쪽이 땅 모양으로 자른다) */
function hatch(g: CanvasRenderingContext2D, left: number, top: number, width: number, height: number): void {
  g.strokeStyle = 'rgba(90, 60, 40, 0.13)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = left - height; x < left + width; x += 7) {
    g.moveTo(x, top + height);
    g.lineTo(x + height, top);
  }
  g.stroke();
}

/** 옛 지도 테두리: 지도 틀 바깥 띠에 10°마다 먹·종이 칸을 번갈아 칠하고 두 줄로 두른다 */
function drawNeatline(g: CanvasRenderingContext2D, rect: { x: number; y: number; width: number; height: number }): void {
  const { x: left, y: top, width, height } = rect;
  const band = WORLD_MAP_POSTER.neatline;
  g.save();
  for (let i = 0; i < 36; i++) {
    g.fillStyle = i % 2 === 0 ? INK : PAPER;
    const x0 = left + (width * i) / 36;
    g.fillRect(x0, top - band, width / 36, band);
    g.fillRect(x0, top + height, width / 36, band);
  }
  const rows = Math.round((36 * height) / width);
  for (let i = 0; i < rows; i++) {
    g.fillStyle = i % 2 === 0 ? INK : PAPER;
    const y0 = top + (height * i) / rows;
    g.fillRect(left - band, y0, band, height / rows);
    g.fillRect(left + width, y0, band, height / rows);
  }
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  g.strokeRect(left, top, width, height);
  g.lineWidth = 1.6;
  g.strokeRect(left - band, top - band, width + 2 * band, height + 2 * band);
  g.restore();
}

/** 손글씨 낙서 색 (빨간 사인펜) */
const MARKER = 'rgba(206, 42, 38, 0.9)';
/** 손글씨 글꼴: 기기에 있는 손글씨체, 없으면 필기체 (글자마다 흔들어 손으로 쓴 맛을 낸다) */
const HANDWRITING = FONT_STACKS.marker;

/**
 * 주인이 사인펜으로 한국에 친 동그라미와 "I'm here!" 낙서 (2026-12-13 사용자 요청).
 * 동그라미는 한 바퀴를 조금 넘겨 겹치고 반지름이 출렁이며, 글은 오른쪽 아래(일본 남쪽 바다)에 비스듬히 쓰고 짧은 화살표로 잇는다.
 * 방문자 꼬리표가 피해 갈 자리(글·화살표 점들)를 돌려준다.
 */
function drawHomeDoodle(g: CanvasRenderingContext2D, x: number, y: number): (readonly [number, number])[] {
  const rand = random(1213);
  g.save();
  g.strokeStyle = MARKER;
  g.fillStyle = MARKER;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // 동그라미: 시작점을 살짝 넘겨 끝나는 기운 타원, 반지름이 천천히 출렁인다
  const rx = 40;
  const ry = 46;
  const tilt = -0.35;
  const start = -2.4;
  const sweep = Math.PI * 2 + 0.55;
  const wobble = [rand() * 6, rand() * 6, rand() * 6];
  g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const a = start + sweep * t;
    // 끝으로 갈수록 바깥으로 벌어져 겹친 자리가 어긋난다
    const r = 1 + 0.05 * Math.sin(2 * a + wobble[0]) + 0.03 * Math.sin(3 * a + wobble[1]) + 0.1 * t * t;
    const ex = Math.cos(a) * rx * r;
    const ey = Math.sin(a) * ry * r;
    const px = x + ex * Math.cos(tilt) - ey * Math.sin(tilt);
    const py = y + ex * Math.sin(tilt) + ey * Math.cos(tilt) + Math.sin(a * 5 + wobble[2]) * 0.8;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();

  // 글: 동그라미 오른쪽 아래, 글자마다 크기·기울기·높이를 조금씩 흔든다
  const text = "I'm here!";
  const textX = x + 58;
  const textY = y + 92;
  const angle = -0.12;
  g.save();
  g.translate(textX, textY);
  g.rotate(angle);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  let cursor = 0;
  for (const char of text) {
    const size = 34 + (rand() - 0.5) * 4;
    g.font = `bold ${size.toFixed(1)}px ${HANDWRITING}`;
    g.save();
    g.translate(cursor, (rand() - 0.5) * 4);
    g.rotate((rand() - 0.5) * 0.14);
    g.fillText(char, 0, 0);
    g.restore();
    cursor += g.measureText(char).width + 0.5;
  }
  // 밑줄 한 번 (출렁이게)
  g.lineWidth = 2.6;
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const px = -4 + (cursor + 6) * u;
    const py = 9 + Math.sin(u * Math.PI * 2.5 + 1) * 1.6 + u * 2;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();
  g.restore();

  // 화살표: 글 머리에서 동그라미 오른쪽 아래로 휘어 올라간다
  const from = [textX - 6, textY - 30] as const;
  const to = [x + rx * 0.72, y + ry * 0.78] as const;
  const bend = [from[0] - 22, (from[1] + to[1]) / 2 + 4] as const;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(from[0], from[1]);
  g.quadraticCurveTo(bend[0], bend[1], to[0], to[1]);
  g.stroke();
  const back = Math.atan2(to[1] - bend[1], to[0] - bend[0]);
  g.beginPath();
  for (const side of [-1, 1]) {
    g.moveTo(to[0], to[1]);
    g.lineTo(to[0] - Math.cos(back + side * 0.5) * 13, to[1] - Math.sin(back + side * 0.5) * 13);
  }
  g.stroke();
  g.restore();

  // 꼬리표가 피할 자리: 글을 따라 몇 점, 화살표 가운데
  const along = (u: number) => [textX + cursor * u * Math.cos(angle), textY - 12 + cursor * u * Math.sin(angle)] as const;
  return [along(0), along(0.5), along(1), bend];
}

/** 압정 핀: 바늘 그림자, 빨간 머리, 빛 */
function drawPin(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.fillStyle = 'rgba(40, 30, 20, 0.35)';
  g.beginPath();
  g.ellipse(x + 6, y + 5, 9, 5, 0.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c8332a';
  g.beginPath();
  g.arc(x, y - 3, 9, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255, 235, 220, 0.85)';
  g.beginPath();
  g.arc(x - 3, y - 6, 3, 0, Math.PI * 2);
  g.fill();
}

/** 글자 사이를 띄운 글 (옛 지도 글씨) */
function spaced(text: string): string {
  return [...text].join('\u2009');
}

/** 핀 옆 도시 이름: 종이색 테두리를 두른 작은 대문자 */
function drawCityName(g: CanvasRenderingContext2D, name: string, x: number, y: number): void {
  g.font = 'bold 17px Georgia, "Times New Roman", serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(241, 227, 196, 0.92)';
  g.strokeText(name, x + 13, y - 4);
  g.fillStyle = INK;
  g.fillText(name, x + 13, y - 4);
}

/**
 * 방문자 자리: 금색 별 핀과 "YOU ARE HERE" 꼬리표. 꼬리표는 별의 오른쪽 위·왼쪽 위·오른쪽 아래·왼쪽 아래 중
 * 지도 틀 안(사진이 덮는 위쪽 띠 `clearTop` 아래)에 들고 다른 핀·도시 이름(`avoid`)을 덮지 않는 첫 자리에 단다.
 */
function drawVisitor(
  g: CanvasRenderingContext2D,
  place: VisitorPlace,
  [x, y]: readonly [number, number],
  rect: { x: number; y: number; width: number; height: number },
  avoid: readonly (readonly [number, number])[],
): void {
  // 별 머리
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(40, 30, 20, 0.35)';
  g.beginPath();
  g.ellipse(5, 6, 11, 6, 0.4, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 15 : 6.5;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r - 4);
  }
  g.closePath();
  g.fillStyle = '#f2b72e';
  g.fill();
  g.strokeStyle = '#6a4a12';
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();

  // 꼬리표 크기: 두 줄 (YOU ARE HERE / near 도시)
  const head = 'YOU ARE HERE';
  const sub = `near ${place.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}`;
  g.font = 'italic 15px Georgia, "Times New Roman", serif';
  const subWidth = g.measureText(sub).width;
  g.font = 'bold 18px Georgia, "Times New Roman", serif';
  const width = Math.max(g.measureText(head).width, subWidth) + 20;
  const height = 46;
  const boxAt = (dx: number, dy: number) => ({ left: dx < 0 ? x + dx - width : x + dx, top: y + dy - (dy < 0 ? height : 0) });
  const fits = ({ left, top }: { left: number; top: number }) =>
    left > rect.x + 4 &&
    left + width < rect.x + rect.width - 4 &&
    top > Math.max(rect.y + 4, WORLD_MAP_POSTER.clearTop) &&
    top + height < rect.y + rect.height - 4 &&
    avoid.every(([px, py]) => px < left - 16 || px > left + width + 110 || py < top - 22 || py > top + height + 16);
  const offsets = [
    [40, -26],
    [-40, -26],
    [40, 26],
    [-40, 26],
  ] as const;
  const [dx, dy] = offsets.find(([ox, oy]) => fits(boxAt(ox, oy))) ?? offsets[0];
  const { left, top } = boxAt(dx, dy);

  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x + Math.sign(dx) * 12, y + Math.sign(dy) * 10 - 4);
  g.lineTo(dx < 0 ? left + width : left, dy < 0 ? top + height : top);
  g.stroke();
  g.fillStyle = 'rgba(250, 241, 214, 0.95)';
  g.fillRect(left, top, width, height);
  g.strokeRect(left, top, width, height);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#b8352c';
  g.fillText(head, left + 10, top + 14);
  g.fillStyle = INK;
  g.font = 'italic 15px Georgia, "Times New Roman", serif';
  g.fillText(sub, left + 10, top + 34);
}

/** 여덟 갈래 나침반과 N */
function drawCompass(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(241, 227, 196, 0.35)';
  g.beginPath();
  g.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const long = i % 2 === 0;
    const reach = long ? r : r * 0.55;
    const side = long ? r * 0.16 : r * 0.12;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const tip = [Math.cos(a) * reach, Math.sin(a) * reach];
    const l = [Math.cos(a - Math.PI / 2) * side, Math.sin(a - Math.PI / 2) * side];
    const rr = [Math.cos(a + Math.PI / 2) * side, Math.sin(a + Math.PI / 2) * side];
    // 갈래마다 반은 짙게, 반은 밝게 칠해 입체로 보이게
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(tip[0], tip[1]);
    g.lineTo(l[0], l[1]);
    g.closePath();
    g.fill();
    g.fillStyle = long ? '#e2b04f' : '#f1e3c4';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(tip[0], tip[1]);
    g.lineTo(rr[0], rr[1]);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.fillStyle = INK;
  g.font = `bold ${Math.round(r * 0.42)}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.fillText('N', 0, -r - 4);
  g.restore();
}

/** 아래 띠: 왼쪽 줄무늬 노을 해, 가운데 제목·네 빛깔 줄·영문 부제, 오른쪽 축척 막대와 축척 */
function drawTitleBand(g: CanvasRenderingContext2D, mapBottom: number): void {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const middle = (mapBottom + WORLD_MAP_POSTER.neatline + H - 40) / 2;
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 92px Georgia, "Times New Roman", serif';
  g.fillText(spaced('WORLD MAP'), W / 2, middle - 22);
  // 제목 밑 네 빛깔 줄
  const stripeWidth = 560;
  SUNSET_STRIPES.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(W / 2 - stripeWidth / 2, middle + 32 + i * 6, stripeWidth, 4.5);
  });
  g.fillStyle = INK;
  g.font = 'italic 25px Georgia, "Times New Roman", serif';
  g.fillText("A Traveler's Atlas  ·  Pacific Edition", W / 2, middle + 76);

  drawSunsetBadge(g, 190, middle + 4, 70);

  // 축척 (오른쪽): 위에 비율, 아래에 축척 막대
  const barX = W - 96 - 4 * 64;
  const barY = middle + 22;
  const step = 64;
  g.fillStyle = INK;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.font = 'italic 26px Georgia, "Times New Roman", serif';
  g.fillText('1 : 40,000,000', W - 96, middle - 34);
  g.lineWidth = 2;
  g.strokeStyle = INK;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 === 0 ? INK : PAPER;
    g.fillRect(barX + i * step, barY, step, 14);
    g.strokeRect(barX + i * step, barY, step, 14);
  }
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.font = '21px Georgia, "Times New Roman", serif';
  g.textBaseline = 'bottom';
  for (const [i, label] of [
    [0, '0'],
    [2, '2000'],
    [4, '4000 km'],
  ] as const)
    g.fillText(label, barX + i * step, barY - 6);
}

/** 70년대풍 노을 해: 둥근 해를 가로 줄무늬로 칠하고 아래로 갈수록 틈을 벌려 자른 반원, 밑에 수평선 */
function drawSunsetBadge(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.arc(0, 0, r, Math.PI, 0);
  g.closePath();
  g.clip();
  const bands = SUNSET_STRIPES.length;
  for (let i = 0; i < bands; i++) {
    const top = -r + (r * i) / bands;
    const gap = i === 0 ? 0 : 3 + i * 2.2;
    g.fillStyle = SUNSET_STRIPES[i];
    g.fillRect(-r, top + gap, 2 * r, r / bands - gap);
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x - r - 22, y + 1.5);
  g.lineTo(x + r + 22, y + 1.5);
  g.stroke();
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x - r + 4, y + 10);
  g.lineTo(x + r - 4, y + 10);
  g.moveTo(x - r * 0.6, y + 17);
  g.lineTo(x + r * 0.6, y + 17);
  g.stroke();
}

/** 바랜 가장자리, 얼룩 몇 점 */
function drawAging(g: CanvasRenderingContext2D, rand: () => number): void {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const edge = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  edge.addColorStop(0, 'rgba(150, 110, 50, 0)');
  edge.addColorStop(1, 'rgba(150, 110, 50, 0.26)');
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 3; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 40 + rand() * 110;
    const stain = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    stain.addColorStop(0, 'rgba(160, 120, 60, 0.03)');
    stain.addColorStop(0.85, 'rgba(160, 120, 60, 0.06)');
    stain.addColorStop(1, 'rgba(160, 120, 60, 0)');
    g.fillStyle = stain;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

/** 네 귀퉁이를 비스듬히 덮은 반투명 마스킹 테이프 */
function drawTape(g: CanvasRenderingContext2D, rand: () => number): void {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const inset = 22;
  for (const [x, y, a] of [
    [inset, inset, -0.75],
    [W - inset, inset, 0.75],
    [inset, H - inset, 0.75],
    [W - inset, H - inset, -0.75],
  ] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(a + (rand() - 0.5) * 0.2);
    g.fillStyle = 'rgba(238, 226, 186, 0.88)';
    g.fillRect(-95, -30, 190, 60);
    g.fillStyle = 'rgba(120, 95, 50, 0.12)';
    g.fillRect(-95, -30, 190, 4);
    g.fillRect(-95, 26, 190, 4);
    g.restore();
  }
}

/** 0~1 값 노이즈 (격자 꼭짓점 난수를 부드럽게 잇는다). 같은 씨앗이면 늘 같다 */
function valueNoise(x: number, y: number, seed: number): number {
  const hash = (ix: number, iy: number) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * sx;
  const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * sx;
  return top + (bottom - top) * sy;
}

/** 여러 크기 노이즈를 겹친 노이즈 맵 (0~1) */
function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x, y, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / norm;
}

/**
 * 그림 (x, y) px 자리에서 종이 끝이 찢겨 나간 깊이 (px, `tear.min`~`tear.max`). 노이즈 맵 셋을 겹친다:
 * 긴 물결(종이 끝이 들쭉날쭉), 드문드문 크게 뜯긴 자국, 잔 톱니(찢긴 섬유).
 */
export function tearDepth(x: number, y: number): number {
  const { min, max } = WORLD_MAP_POSTER.tear;
  const wave = fbm(x * 0.011, y * 0.011, 4, 11);
  const bite = Math.max(0, fbm(x * 0.0045, y * 0.0045, 3, 23) - 0.56) * 2.6;
  const fray = fbm(x * 0.09, y * 0.09, 2, 37);
  return Math.min(max, min + wave * wave * 36 + bite * 34 + fray * 7);
}

/**
 * 가장자리를 노이즈 맵으로 찢는다: 네 변마다 변을 따라 찢긴 깊이(`tearDepth`)를 한 번 재 두고,
 * 그보다 바깥은 투명(벽이 보인다), 찢긴 끝은 밝은 섬유, 그 안쪽 띠는 해져 누렇게 바랜다.
 */
function tearEdges(g: CanvasRenderingContext2D): void {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const { max, worn } = WORLD_MAP_POSTER.tear;
  const band = max + worn;
  const along = (length: number, at: (i: number) => number) => Float32Array.from({ length }, (_, i) => at(i));
  const top = along(W, (x) => tearDepth(x, 0));
  const bottom = along(W, (x) => tearDepth(x, H - 1));
  const left = along(H, (y) => tearDepth(0, y));
  const right = along(H, (y) => tearDepth(W - 1, y));
  const image = g.getImageData(0, 0, W, H);
  const data = image.data;
  for (let y = 0; y < H; y++) {
    const edgeRow = y < band || y >= H - band;
    for (let x = 0; x < W; x++) {
      if (!edgeRow && x === band) x = W - band;
      // 가장 가까운 찢긴 끝까지 안쪽으로 든 거리 (음수면 찢겨 나간 곳)
      const into = Math.min(y - top[x], H - 1 - y - bottom[x], x - left[y], W - 1 - x - right[y]);
      if (into >= worn + 3) continue;
      const i = (y * W + x) * 4;
      if (into < 0) {
        data[i + 3] = 0;
        continue;
      }
      if (into < 3) {
        // 찢긴 끝: 밝은 종이 섬유가 들쭉날쭉 (절반쯤은 알파 자르기에 걸려 빠진다)
        data[i] += (246 - data[i]) * 0.7;
        data[i + 1] += (238 - data[i + 1]) * 0.7;
        data[i + 2] += (218 - data[i + 2]) * 0.7;
        if (into < 1.5) data[i + 3] = Math.round(255 * valueNoise(x * 0.7, y * 0.7, 53));
        continue;
      }
      // 해진 띠: 끝에 가까울수록 누렇고 어둡게, 얼룩진 정도도 노이즈로
      const t = 1 - (into - 3) / worn;
      const dirt = t * t * (0.18 + 0.22 * valueNoise(x * 0.04, y * 0.04, 71));
      data[i] = data[i] * (1 - dirt) + 128 * dirt;
      data[i + 1] = data[i + 1] * (1 - dirt) + 92 * dirt;
      data[i + 2] = data[i + 2] * (1 - dirt) + 44 * dirt;
    }
  }
  g.putImageData(image, 0, 0);
}

/** 인쇄 종이 결: 픽셀마다 조금씩 밝기를 흔든다 */
function addGrain(g: CanvasRenderingContext2D, rand: () => number): void {
  const [W, H] = WORLD_MAP_POSTER.canvas;
  const image = g.getImageData(0, 0, W, H);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  g.putImageData(image, 0, 0);
}
