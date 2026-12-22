import { newCanvas } from './canvasArt';
/**
 * 창밖 노을 하늘 그림 (sRGB 캔버스): 위는 보랏빛 남색, 지평선으로 갈수록 분홍·주황으로 밝아지고, 해 둘레(`sunU`, 가로 0~1)가 가장 밝다.
 * 아래 `ground` 몫은 해를 등진 낮은 지붕 실루엣이다. 환경 맵 창(`handheld/look/duskEnvironment.ts`)과 로딩 화면(`bootCover.ts`)이 쓴다.
 * 실제 창밖 판(`handheld/look/deskRoom.ts`)은 3D 집(`handheld/look/outside.ts`)이 그 앞에 서므로 `rooftops`를 끄고 아래를 실루엣 없는 노을 안개로만 채운다
 * (2026-12-13 사용자 보고: 그림 지붕이 3D 집과 겹쳐 덮여 보였다).
 * 로딩 화면이 three.js보다 먼저 뜨므로 이 파일은 three.js를 가져오지 않는다.
 */
export function drawSunsetSky(width = 512, height = 512, sunU = 0.3, ground = 0.3, rooftops = true): HTMLCanvasElement {
  const canvas = newCanvas(width, height);
  const g = canvas.getContext('2d')!;
  const horizon = height * (1 - ground);
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#4b4a8c');
  sky.addColorStop(0.4, '#a26a8e');
  sky.addColorStop(0.72, '#d9746a');
  sky.addColorStop(0.92, '#ffaa5c');
  sky.addColorStop(1, '#ffd08a');
  g.fillStyle = sky;
  g.fillRect(0, 0, width, horizon);
  // 지평선 가까이 낮게 걸린 해의 번짐
  const sun = g.createRadialGradient(width * sunU, horizon, 0, width * sunU, horizon, width * 0.45);
  sun.addColorStop(0, 'rgba(255,240,200,1)');
  sun.addColorStop(0.08, 'rgba(255,214,140,0.9)');
  sun.addColorStop(0.4, 'rgba(255,150,90,0.35)');
  sun.addColorStop(1, 'rgba(255,120,80,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, width, horizon);
  if (!rooftops) {
    // 지평선 아래: 해 쪽이 밝은 노을 안개가 아래로 갈수록 짙은 보랏빛 땅으로 가라앉는다 (선이나 실루엣 없이)
    const haze = g.createLinearGradient(0, horizon, 0, height);
    haze.addColorStop(0, '#f2b07a');
    haze.addColorStop(0.12, '#c98070');
    haze.addColorStop(0.45, '#8a5262');
    haze.addColorStop(1, '#4e3040');
    g.fillStyle = haze;
    g.fillRect(0, horizon, width, height - horizon);
    const glow = g.createRadialGradient(width * sunU, horizon, 0, width * sunU, horizon, width * 0.35);
    glow.addColorStop(0, 'rgba(255,214,150,0.55)');
    glow.addColorStop(1, 'rgba(255,150,100,0)');
    g.fillStyle = glow;
    g.fillRect(0, horizon, width, height - horizon);
    return canvas;
  }
  // 지붕 실루엣: 노을 안개에 옅은 먼 지붕 줄, 그 앞의 짙은 가까운 지붕 줄
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const row = (color: string, base: number, low: number, high: number, narrow: number, wide: number) => {
    g.fillStyle = color;
    for (let x = 0; x < width; ) {
      const w = width * (narrow + random() * (wide - narrow));
      const h = height * (low + random() * (high - low));
      g.fillRect(x, base - h, w + 1, height);
      if (random() < 0.5) {
        // 세모 지붕
        g.beginPath();
        g.moveTo(x, base - h);
        g.lineTo(x + w / 2, base - h - height * 0.015);
        g.lineTo(x + w, base - h);
        g.fill();
      }
      x += w;
    }
  };
  row('#9a5a62', horizon, 0.005, 0.025, 0.03, 0.07);
  row('#5a3240', horizon + height * 0.05, 0.0, 0.03, 0.05, 0.12);
  row('#2e1c28', horizon + height * 0.13, 0.0, 0.04, 0.08, 0.16);
  return canvas;
}
