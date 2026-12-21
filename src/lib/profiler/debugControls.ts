/**
 * 디버그 패널(프레임 표시, `frameCounter.ts`)의 씬 단추 (docs/lib/profiler/debugPanel.md "디버그 패널").
 * 콘텐츠와 공용 모듈이 여기에 단추를 올리면 어느 씬이든 같은 패널 한곳에 모인다. 두 가지다.
 *
 * - **바로 단추(`toggle`):** 다시 불러오지 않고 켜고 끄는 값 (예: 구체 들판 컬링). 콘텐츠가 사라질 때 `dispose`로 내린다.
 * - **주소 단추(`flag`):** 주소 쿼리로만 정해지는 값 (`?post=off`, `?batch=off` 따위). 누르면 그 쿼리를 바꿔 다시 불러온다.
 *   값을 읽는 곳이 지금 값을 알린다. 기억하지 않으므로 주소에서 쿼리를 지우면 기본값으로 돌아간다.
 *
 * DOM을 만들지 않는다. 패널이 `version`으로 바뀐 것을 알아채 단추를 다시 그린다.
 */

/** 다시 불러오지 않고 켜고 끄는 단추 */
export interface DebugToggle {
  readonly name: string;
  get(): boolean;
  set(on: boolean): void;
}

/** 주소 쿼리 하나로 정하는 값. `onValue`·`offValue`의 `null`은 쿼리를 지운다는 뜻이다 (그쪽이 기본값) */
export interface DebugFlag {
  /** 주소 쿼리 이름 (`post`) */
  readonly param: string;
  /** 이 페이지에서 지금 켜져 있나 */
  readonly on: boolean;
  /** 켤 때 쓸 쿼리 값. 기본 `null`(지움) */
  readonly onValue?: string | null;
  /** 끌 때 쓸 쿼리 값. 기본 `'off'` */
  readonly offValue?: string | null;
}

export class DebugControls {
  private readonly toggles: DebugToggle[] = [];
  private readonly flags = new Map<string, DebugFlag>();
  private changes = 0;

  /** 단추 목록이 바뀔 때마다 오른다. 패널은 이 값이 바뀔 때만 단추를 다시 만든다 */
  get version(): number {
    return this.changes;
  }

  /** 바로 단추를 올린다. 돌려받은 함수로 내린다 (`ctx.own`에 맡기기 좋게 `{ dispose }`) */
  toggle(name: string, get: () => boolean, set: (on: boolean) => void): { dispose(): void } {
    const toggle: DebugToggle = { name, get, set };
    this.toggles.push(toggle);
    this.changes++;
    return {
      dispose: () => {
        const at = this.toggles.indexOf(toggle);
        if (at < 0) return;
        this.toggles.splice(at, 1);
        this.changes++;
      },
    };
  }

  /** 주소 단추를 올린다. 같은 쿼리를 다시 알리면 마지막 값으로 바꾼다 (값을 여러 곳이 읽어도 단추는 하나) */
  flag(flag: DebugFlag): void {
    const old = this.flags.get(flag.param);
    if (old && old.on === flag.on && old.onValue === flag.onValue && old.offValue === flag.offValue) return;
    this.flags.set(flag.param, flag);
    this.changes++;
  }

  toggleList(): readonly DebugToggle[] {
    return this.toggles;
  }

  flagList(): DebugFlag[] {
    return [...this.flags.values()];
  }
}

/** 이 페이지의 공용 단추 목록 */
export const debugControls = new DebugControls();

/** 주소 단추를 눌렀을 때 갈 주소: 지금 켜져 있으면 끈 값으로, 꺼져 있으면 켠 값으로 쿼리를 바꾼다. 다른 쿼리·해시는 그대로다 */
export function flagHref(href: string, flag: DebugFlag): string {
  const url = new URL(href);
  const value = flag.on ? (flag.offValue === undefined ? 'off' : flag.offValue) : (flag.onValue ?? null);
  // `URLSearchParams`는 값 없는 쿼리(`?profile`, `&edit`)를 `profile=`로 바꾸므로 조각을 직접 고친다
  const parts = url.search.replace(/^\?/, '').split('&').filter((part) => part && decodeURIComponent(part.split('=')[0]) !== flag.param);
  if (value !== null) parts.push(`${encodeURIComponent(flag.param)}=${encodeURIComponent(value)}`);
  url.search = parts.length ? `?${parts.join('&')}` : '';
  return url.toString();
}
