import { ScreenPassList, type PassFactory } from '../../../lib/shading/post';
import type { PassModuleName } from '../../../lib/shading/post/passes/modules';
import { MEADOW_PASS_OPTIONS, MEADOW_TUNING, TUNED } from '../tuning';

/** 스크린 패스 모듈 하나 (두 길이 같다: 이름·켜짐·지우기) */
interface MeadowPass {
  readonly name: string;
  readonly enabled: boolean;
  dispose(): void;
}

/**
 * 초원 화면의 스크린 패스 (docs/lib/screenPass.md): 처음 순서는 캠코더 렌즈 왜곡 → 젖은 렌즈(흐림, 빗방울) → 필름 룩(그레인·주사선·비네트·바랜 색).
 * 순서와 들어가는 모듈은 튜닝 `post.chain`이 정하고(docs/tools/editor.md), 모듈 값은 페이지 `lensDistortion`, `wetLens`, `filmLook`을 매 프레임 읽는다.
 * 모듈을 만드는 함수는 고른 길이 넘긴다 (three 길 `standaloneNodePassFactories`, gpu 길 `standaloneGpuPassFactories`).
 * `tail`은 체인 맨 끝에 늘 붙는 모듈이다 (gpu 길의 캠코더 HUD. three 길은 HUD를 층으로 덮는다).
 * 모듈은 `Graphics.setScreenPasses`로 엔진에 맡기므로 엔진이 지운다.
 */
export class MeadowScreenPasses<P extends MeadowPass> {
  private readonly list: ScreenPassList<P>;
  private stop: (() => void) | null = null;

  constructor(
    factories: Partial<Record<PassModuleName, PassFactory<P>>>,
    private readonly tail: P | null = null,
  ) {
    this.list = new ScreenPassList<P>(factories, false);
  }

  /** 지금 순서의 모듈. 체인에 없는 모듈의 튜닝 페이지는 꺼짐으로 둔다. */
  passes(): P[] {
    const chain = TUNED.post.chain;
    for (const name of MEADOW_PASS_OPTIONS) MEADOW_TUNING.setActive(name, chain.includes(name));
    const passes = this.list.update(chain);
    return this.tail ? [...passes, this.tail] : passes;
  }

  /** 순서 값이 바뀔 때마다 새 모듈 배열로 부른다 (편집기). */
  watch(onChange: (passes: P[]) => void): void {
    this.stop?.();
    this.stop = MEADOW_TUNING.onChange(() => onChange(this.passes()), 'post', 'chain');
  }

  /** @param sceneTime 빗방울이 따라가는 씬 시간(초). 일시 정지하면 멈춘다. */
  set(sceneTime: number): void {
    // 그레인과 떨림은 일시 정지해도 살아 움직이도록 실제 시계를 쓴다.
    this.list.tick({ clock: (performance.now() / 1000) % 1000, scene: sceneTime });
  }

  /** 순서 지켜보기를 끊는다. 모듈은 엔진이 지운다. */
  dispose(): void {
    this.stop?.();
    this.stop = null;
    this.list.dispose();
  }
}
