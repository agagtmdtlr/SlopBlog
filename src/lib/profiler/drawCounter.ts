/** 한 프레임 동안 WebGL에 보낸 그리기 (모두 인스턴스 수를 곱한 값) */
export interface DrawTotals {
  /** 그리기 API 호출 수 (`drawArrays`·`drawElements`·…Instanced, 여러 개 그리기 확장은 호출 하나) */
  calls: number;
  /** 그중 인스턴싱 호출 수 */
  instancedCalls: number;
  /** 인스턴싱 호출이 그린 인스턴스 수의 합 */
  instances: number;
  /** 보낸 정점 수: 호출의 정점(인덱스가 있으면 인덱스) 수 × 인스턴스 수 */
  vertices: number;
  /** 삼각형(폴리곤) 수: 삼각형·띠·부채 모드를 삼각형으로 센 수 × 인스턴스 수 */
  triangles: number;
  /** 선분 수 × 인스턴스 수 */
  lines: number;
  /** 점 수 × 인스턴스 수 */
  points: number;
}

/** WebGL 그리기 모드 (상수 값) */
const POINTS = 0x0000;
const LINES = 0x0001;
const LINE_LOOP = 0x0002;
const LINE_STRIP = 0x0003;
const TRIANGLES = 0x0004;
const TRIANGLE_STRIP = 0x0005;
const TRIANGLE_FAN = 0x0006;

/** 모드와 정점 수로 그려지는 도형 수 (인스턴스 하나) */
export function primitivesOf(mode: number, count: number): { triangles: number; lines: number; points: number } {
  const n = Math.max(0, Math.floor(count));
  switch (mode) {
    case TRIANGLES:
      return { triangles: Math.floor(n / 3), lines: 0, points: 0 };
    case TRIANGLE_STRIP:
    case TRIANGLE_FAN:
      return { triangles: Math.max(0, n - 2), lines: 0, points: 0 };
    case LINES:
      return { triangles: 0, lines: Math.floor(n / 2), points: 0 };
    case LINE_STRIP:
      return { triangles: 0, lines: Math.max(0, n - 1), points: 0 };
    case LINE_LOOP:
      return { triangles: 0, lines: n >= 2 ? n : 0, points: 0 };
    case POINTS:
      return { triangles: 0, lines: 0, points: n };
    default:
      return { triangles: 0, lines: 0, points: 0 };
  }
}

const emptyTotals = (): DrawTotals => ({ calls: 0, instancedCalls: 0, instances: 0, vertices: 0, triangles: 0, lines: 0, points: 0 });

type Fn = (...args: never[]) => unknown;
type Patchable = Record<string, unknown>;
type NumberList = ArrayLike<number>;

/**
 * WebGL 컨텍스트의 그리기 함수를 감싸 실제로 보낸 호출·정점·도형 수를 센다 (docs/lib/profiler/webgl.md "그리기 세기").
 * three.js의 `renderer.info`는 정점을 세지 않고 띠·부채 모드와 여러 개 그리기(BatchedMesh)를 다르게 세므로, 그리기 API 자리에서 직접 센다.
 * 인스턴싱 호출(`InstancedMesh`, `InstancedBufferGeometry`)은 호출의 인스턴스 수를 곱한다. GPU가 컬링·클리핑으로 버리기 전, 보낸 수다.
 */
export class DrawCounter {
  totals: DrawTotals = emptyTotals();
  private readonly patched = new WeakSet<object>();

  reset(): void {
    this.totals = emptyTotals();
  }

  /** 그리기 하나를 더한다. `instances`가 `null`이면 인스턴싱이 아닌 호출이다. */
  record(mode: number, count: number, instances: number | null): void {
    const t = this.totals;
    t.calls++;
    const times = instances === null ? 1 : Math.max(0, Math.floor(instances));
    if (instances !== null) {
      t.instancedCalls++;
      t.instances += times;
    }
    this.add(mode, count, times);
  }

  private add(mode: number, count: number, times: number): void {
    if (!(count > 0) || times === 0) return;
    const t = this.totals;
    const p = primitivesOf(mode, count);
    t.vertices += Math.floor(count) * times;
    t.triangles += p.triangles * times;
    t.lines += p.lines * times;
    t.points += p.points * times;
  }

  /** 여러 개 그리기 확장의 호출 하나 (`counts[i]`개 정점을 `instances[i]`번) */
  private recordMulti(mode: number, counts: NumberList, countsOffset: number, drawCount: number, instances?: NumberList, instancesOffset = 0): void {
    const t = this.totals;
    t.calls++;
    if (instances) t.instancedCalls++;
    for (let i = 0; i < drawCount; i++) {
      const times = instances ? Math.max(0, Math.floor(instances[instancesOffset + i] ?? 0)) : 1;
      if (instances) t.instances += times;
      this.add(mode, counts[countsOffset + i] ?? 0, times);
    }
  }

  /**
   * 컨텍스트(와 그 여러 개 그리기 확장 `WEBGL_multi_draw`)의 그리기 함수를 감싼다. 같은 컨텍스트에 두 번 감싸지 않는다.
   * 확장은 three.js가 처음 달라고 할 때(`getExtension`) 감싼다. 돌려준 함수를 부르면 원래대로 돌린다.
   */
  install(gl: object): () => void {
    if (this.patched.has(gl)) return () => {};
    this.patched.add(gl);
    const target = gl as Patchable;
    const restores: (() => void)[] = [];
    const wrap = (owner: Patchable, name: string, count: (args: unknown[]) => void) => {
      const original = owner[name];
      if (typeof original !== 'function') return;
      const had = Object.prototype.hasOwnProperty.call(owner, name);
      owner[name] = function (this: unknown, ...args: unknown[]) {
        count(args);
        return (original as Fn).apply(owner, args as never[]);
      };
      restores.push(() => {
        if (had) owner[name] = original;
        else delete owner[name];
      });
    };
    const n = (value: unknown) => Number(value);
    wrap(target, 'drawArrays', (a) => this.record(n(a[0]), n(a[2]), null));
    wrap(target, 'drawElements', (a) => this.record(n(a[0]), n(a[1]), null));
    wrap(target, 'drawRangeElements', (a) => this.record(n(a[0]), n(a[3]), null));
    wrap(target, 'drawArraysInstanced', (a) => this.record(n(a[0]), n(a[2]), n(a[3])));
    wrap(target, 'drawElementsInstanced', (a) => this.record(n(a[0]), n(a[1]), n(a[4])));

    const patchMultiDraw = (ext: unknown) => {
      if (!ext || typeof ext !== 'object' || this.patched.has(ext)) return;
      this.patched.add(ext);
      restores.push(() => this.patched.delete(ext));
      const e = ext as Patchable;
      const list = (value: unknown) => value as NumberList;
      wrap(e, 'multiDrawArraysWEBGL', (a) => this.recordMulti(n(a[0]), list(a[3]), n(a[4]), n(a[5])));
      wrap(e, 'multiDrawElementsWEBGL', (a) => this.recordMulti(n(a[0]), list(a[1]), n(a[2]), n(a[6])));
      wrap(e, 'multiDrawArraysInstancedWEBGL', (a) => this.recordMulti(n(a[0]), list(a[3]), n(a[4]), n(a[7]), list(a[5]), n(a[6])));
      wrap(e, 'multiDrawElementsInstancedWEBGL', (a) =>
        this.recordMulti(n(a[0]), list(a[1]), n(a[2]), n(a[8]), list(a[6]), n(a[7])),
      );
    };
    const getExtension = target.getExtension;
    if (typeof getExtension === 'function') {
      const had = Object.prototype.hasOwnProperty.call(target, 'getExtension');
      target.getExtension = (name: string) => {
        const ext = (getExtension as Fn).apply(target, [name] as never[]);
        if (name === 'WEBGL_multi_draw') patchMultiDraw(ext);
        return ext;
      };
      restores.push(() => {
        if (had) target.getExtension = getExtension;
        else delete target.getExtension;
      });
    }
    return () => {
      for (const restore of restores.reverse()) restore();
      this.patched.delete(gl);
    };
  }
}
