import { describe, expect, it, vi } from 'vitest';
import { compareContent, type ContentCase } from './contentCompare';
import { loadDawn } from './headless';
import type { FrameView } from '../../src/runtime/frame';
import { TUNED as TRAIN } from '../../src/content/train/tuning';
import { cameraView as trainCamera } from '../../src/content/train/world';
import { giantHandView } from '../../src/content/giant-hand';
import { materialsView } from '../../src/content/materials';

/** 기차의 카메라·빛 (`TrainContent.render`와 같다) */
function trainView(aspect: number): FrameView {
  const e = TRAIN.environment;
  return { camera: trainCamera(aspect), environment: { lightDirection: e.sunDirection, lightColor: [1, 1, 1], skyColor: e.sky, groundColor: e.sky, background: e.sky } };
}

/**
 * 옮긴 콘텐츠마다 같은 장면을 두 길로 그려 캔버스 픽셀을 견준다 (결정 N8, 포팅 단계 6, docs/lib/render/post.md "확인").
 * 기준: 평균 차이 1/255 아래, 8/255를 넘는 픽셀 1% 아래. 콘텐츠를 옮기면 여기에 한 줄을 더하고 결과를 docs/plans/webgpuPort/results.md에 적는다.
 */
const CASES: ContentCase[] = [
  {
    name: 'train',
    view: trainView,
    async three(graphics) {
      const { TrainLayer } = await import('../../src/content/train/graphics/trainLayer');
      graphics.addLayer(new TrainLayer());
    },
    async gpu(render) {
      const { TrainGpuScene } = await import('../../src/content/train/graphics/gpu/trainGpuScene');
      return new TrainGpuScene(render);
    },
  },
  {
    name: 'giant-hand',
    view: () => giantHandView(),
    async three(graphics) {
      const { BlockoutLayer } = await import('../../src/content/giant-hand/graphics/blockoutLayer');
      graphics.addLayer(new BlockoutLayer());
    },
    async gpu(render) {
      const { BlockoutGpuScene } = await import('../../src/content/giant-hand/graphics/gpu/blockoutGpuScene');
      return new BlockoutGpuScene(render);
    },
  },
  {
    // 시계를 멈춰 두 길의 칸 돌림·흐르는 무늬를 맞춘다. 이름표는 그림 그릴 문서가 없어 두 길 모두 뺀다
    name: 'materials',
    view: (aspect) => materialsView(aspect),
    async three(graphics) {
      const { MaterialsLayer } = await import('../../src/content/materials/graphics/materialsLayer');
      graphics.addLayer(new MaterialsLayer(fakeCanvas(), { labels: false }));
    },
    async gpu(render) {
      const { MaterialsGpuScene } = await import('../../src/content/materials/graphics/gpu/materialsGpuScene');
      const scene = new MaterialsGpuScene(render, fakeCanvas(), { labels: false });
      return { sync: () => scene.sync(materialsView(1.5).camera), dispose: () => scene.dispose() };
    },
    viewGpu: (aspect) => materialsView(aspect, CLAY_VIEW_LIGHT),
    frozenClock: true,
  },
];

/** 재질 격자의 gpu 길 프레임 빛 (`CLAY_LIGHT`와 같다, 이 파일이 gpu 모듈을 미리 가져오지 않게 적어 둔다) */
const CLAY_VIEW_LIGHT = { lightColor: [1.7, 1.7, 1.7], skyColor: [0.5, 0.52, 0.56], groundColor: [0.12, 0.12, 0.13] } as const;

/** 눌림 처리만 다는 화면 없는 캔버스 */
function fakeCanvas(): HTMLCanvasElement {
  return { width: 192, height: 128, clientWidth: 192, clientHeight: 128, style: {}, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
}

const dawn = await loadDawn();

describe.skipIf(!dawn)('옮긴 콘텐츠: three 길과 gpu 길의 캔버스 픽셀', () => {
  for (const test of CASES) {
    it(test.name, async () => {
      const clock = test.frozenClock ? vi.spyOn(performance, 'now').mockReturnValue(5000) : null;
      const result = await compareContent(test).finally(() => clock?.mockRestore());
      console.log(`${test.name}: 평균 ${result.mean.toFixed(3)} 최대 ${result.max} 8 넘음 ${(result.over * 100).toFixed(2)}% 밝기 ${result.level.toFixed(1)} 그리기 ${result.draws}`);
      expect(result.errors).toEqual([]);
      expect(result.mean).toBeLessThan(1);
      expect(result.over).toBeLessThan(0.01);
    }, 60_000);
  }
});
