import type { BloomValues } from './passes/bloom/params';
import type { HdrCameraValues } from './passes/hdrCamera/params';
import type { FilmLookValues } from './passes/filmLook/params';
import type { LensDistortionValues } from './passes/lensDistortion/params';
import type { LensFlareValues } from './passes/lensFlare/params';
import type { RetroValues } from './passes/retro/params';
import type { WatercolorValues } from './passes/watercolor/params';
import type { SsaoValues } from './passes/ssao/params';
import type { WetLensValues } from './passes/wetLens/params';

/** 모듈 하나를 만드는 함수. 목록에 처음 들어올 때(빠졌다 다시 들어올 때도) 부른다. */
export type PassFactory<P extends ListedPass> = () => P;

/** 목록이 다루는 모듈  */
export interface ListedPass {
  readonly name: string;
  dispose(): void;
}

/** 콘텐츠 없이 만들 수 있는 모듈(`PASS_MODULES`의 `standalone`)의 튜닝 값 */
export interface StandalonePassValues {
  lensDistortion?: LensDistortionValues;
  wetLens?: WetLensValues;
  filmLook?: FilmLookValues;
  lensFlare?: LensFlareValues;
  bloom?: BloomValues;
  ssao?: SsaoValues;
  retro?: RetroValues;
  hdrCamera?: HdrCameraValues;
  watercolor?: WatercolorValues;
}

/** 모듈이 따라가는 시각 (초) */
export interface PassTime {
  /** 실제 시계. 일시 정지해도 흐른다 (필름 룩의 그레인·떨림) */
  readonly clock: number;
  /** 콘텐츠 시간. 일시 정지하면 멈춘다 (젖은 렌즈의 빗방울). 없으면 `clock` */
  readonly scene?: number;
  /** 움직임 줄이기 (`prefers-reduced-motion`): 레트로 열화의 줄 흔들림을 멈춘다. 시각은 콘텐츠가 멈춰서 넘긴다 */
  readonly still?: boolean;
}

/**
 * 이름 목록(콘텐츠 튜닝의 체인 순서 값)으로 스크린 패스 배열을 만든다 (docs/tools/editor.md).
 * 목록이 바뀌면 `update`가 새로 들어온 모듈만 만들고, 남은 모듈은 그대로 쓴다.
 *
 * 빠진 모듈: `owns`가 `true`면 이 목록이 지운다 (체인을 직접 쓰는 메인 페이지).
 * `false`면 지우지 않고 잊기만 한다 (엔진 `setScreenPasses`가 빠진 모듈을 지운다).
 */
export class ScreenPassList<P extends ListedPass> {
  private readonly made = new Map<string, P>();

  constructor(
    private readonly factories: Partial<Record<string, PassFactory<NoInfer<P>>>>,
    private readonly owns: boolean,
  ) {}

  /** 이 목록이 만들 수 있는 모듈 이름 */
  get names(): string[] {
    return Object.keys(this.factories).filter((name) => this.factories[name]);
  }

  /** 이름 목록대로 모듈 배열을 돌려준다. 만드는 함수가 없는 이름은 예외 (콘텐츠 튜닝의 `options`와 맞지 않음) */
  update(names: readonly string[]): P[] {
    const passes = names.map((name) => {
      let pass = this.made.get(name);
      if (!pass) {
        const factory = this.factories[name];
        if (!factory) throw new Error(`스크린 패스 ${name}를 만들 수 없다 (이 콘텐츠의 만드는 함수에 없다)`);
        pass = factory();
        this.made.set(name, pass);
      }
      return pass;
    });
    for (const [name, pass] of this.made) {
      if (names.includes(name)) continue;
      this.made.delete(name);
      if (this.owns) pass.dispose();
    }
    return passes;
  }

  /** 목록에 있는 모듈 (없으면 `undefined`). 콘텐츠가 값을 먹이는 모듈을 찾는다. */
  get<T extends P = P>(name: string): T | undefined {
    return this.made.get(name) as T | undefined;
  }

  /** 시각을 따라가는 모듈에 시각을 넣는다 (필름 룩·레트로 열화 `setClock`, 젖은 렌즈 `setTime`, 레트로 열화 `setStill`). */
  tick(time: PassTime): void {
    for (const pass of this.made.values()) {
      const timed = pass as P & {
        setClock?: (seconds: number) => void;
        setTime?: (seconds: number) => void;
        setStill?: (still: boolean) => void;
      };
      timed.setClock?.(time.clock);
      timed.setTime?.(time.scene ?? time.clock);
      timed.setStill?.(time.still === true);
    }
  }

  /** `owns`면 남은 모듈을 지운다. */
  dispose(): void {
    if (this.owns) for (const pass of this.made.values()) pass.dispose();
    this.made.clear();
  }
}
