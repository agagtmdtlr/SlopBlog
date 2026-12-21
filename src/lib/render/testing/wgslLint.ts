/**
 * WGSL 글을 GPU 없이 훑는 작은 검사 (시험 전용, 제품 코드는 가져오지 않는다). 클라우드에는 브라우저도 셰이더 컴파일러도 없어서
 * 오타가 브라우저에서만 드러나던 것을 시험에서 일부 잡는다 (docs/lib/render.md "함정·한계"). 컴파일러가 아니라서 형·uniformity는 보지 않는다.
 *
 * 보는 것: 괄호 짝, 펼치지 않은 `#import`, 겹친 맨 위 이름, 예약어를 이름으로 씀, 모르는 함수 부르기(선언한 fn·struct·내장 함수·형 생성자 밖),
 * 선언한 fn의 인자 수, `let`으로 둔 이름에 다시 넣기, 한 함수 안에서 같은 이름을 두 번 `let`·`var`로 선언하기(같은 갈래만 보지 않아 거칠게 본다: 같은 깊이),
 * 어디에도 선언하지 않은 이름 쓰기(범위는 보지 않고 글 전체에서 선언한 이름이면 통과시킨다).
 */

/** WGSL 예약어 (명세 "Reserved Words") 가운데 이름으로 쓰기 쉬운 것들과 키워드 */
const RESERVED = new Set(
  (
    'NULL Self abstract active alignas alignof as asm async attribute auto await become cast catch class co_await co_return co_yield coherent column_major common compile ' +
    'concept const_cast consteval constexpr constinit crate debugger decltype delete demote do dynamic_cast enum explicit export extends extern external fallthrough filter ' +
    'final finally friend from fxgroup get goto groupshared highp impl implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod module ' +
    'move mut mutable namespace new nil noexcept noinline nointerpolation noperspective null nullptr of operator package packoffset partition pass patch pixelfragment precise ' +
    'precision premerge priv protected pub public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static ' +
    'static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use ' +
    'using varying virtual volatile wgsl where with writeonly yield ' +
    'alias break case const const_assert continue continuing default diagnostic discard else enable false fn for if let loop override requires return struct switch true var while'
  ).split(' '),
);

const BUILTIN_FUNCTIONS = new Set(
  (
    'abs acos acosh all any arrayLength asin asinh atan atan2 atanh ceil clamp cos cosh countLeadingZeros countOneBits countTrailingZeros cross degrees determinant distance dot ' +
    'exp exp2 extractBits faceForward firstLeadingBit firstTrailingBit floor fma fract frexp insertBits inverseSqrt ldexp length log log2 max min mix modf normalize pow ' +
    'quantizeToF16 radians reflect refract reverseBits round saturate select sign sin sinh smoothstep sqrt step tan tanh transpose trunc bitcast ' +
    'dpdx dpdxCoarse dpdxFine dpdy dpdyCoarse dpdyFine fwidth fwidthCoarse fwidthFine ' +
    'textureDimensions textureGather textureGatherCompare textureLoad textureNumLayers textureNumLevels textureNumSamples textureSample textureSampleBias textureSampleCompare ' +
    'textureSampleCompareLevel textureSampleGrad textureSampleLevel textureSampleBaseClampToEdge textureStore ' +
    'pack4x8snorm pack4x8unorm pack2x16snorm pack2x16unorm pack2x16float unpack4x8snorm unpack4x8unorm unpack2x16snorm unpack2x16unorm unpack2x16float ' +
    'storageBarrier workgroupBarrier textureBarrier atomicLoad atomicStore atomicAdd atomicSub atomicMax atomicMin atomicAnd atomicOr atomicXor atomicExchange'
  ).split(' '),
);

const TYPE_CONSTRUCTOR = /^(f32|f16|i32|u32|bool|vec[234][fhiu]?|mat[234]x[234][fh]?|array)$/;

/** 이름 자리에 올 수 있는 형·주소 공간·속성 값 */
const TYPE_OR_ENUM = /^(f32|f16|i32|u32|bool|vec[234][fhiu]?|mat[234]x[234][fh]?|array|ptr|atomic|sampler|sampler_comparison|texture_\w+|uniform|storage|function|private|workgroup|read|write|read_write|rgba8unorm|r32float)$/;

export interface WgslProblem {
  readonly line: number;
  readonly message: string;
}

/** 주석을 지우고(줄 수는 지킨다) 글을 돌려준다 */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/[^\n]*/g, '');
}

const lineOf = (code: string, index: number): number => code.slice(0, index).split('\n').length;

/** `(`에서 짝 `)`까지의 인자 글을 맨 위 쉼표로 나눈다 */
function splitArgs(code: string, open: number): { args: string[]; end: number } {
  let depth = 0;
  let start = open + 1;
  const args: string[] = [];
  for (let i = open; i < code.length; i++) {
    const c = code[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        const last = code.slice(start, i).trim();
        if (last || args.length > 0) args.push(last);
        return { args, end: i };
      }
    } else if (c === ',' && depth === 1) {
      args.push(code.slice(start, i).trim());
      start = i + 1;
    } else if (c === '<' && depth >= 1) {
      // 형 인자 `vec3<f32>` 안의 쉼표(`array<f32, 4>`)는 넘긴다
      const close = code.indexOf('>', i);
      if (close > i && /^[\w\s,<]*$/.test(code.slice(i + 1, close))) i = close;
    }
  }
  return { args, end: code.length };
}

/** WGSL 글을 훑어 문제를 모은다 */
export function lintWgsl(source: string): WgslProblem[] {
  const problems: WgslProblem[] = [];
  const code = stripComments(source);
  const report = (index: number, message: string) => problems.push({ line: lineOf(code, index), message });

  // 괄호 짝
  const stack: { char: string; index: number }[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '(' || c === '[' || c === '{') stack.push({ char: c, index: i });
    else if (c in pairs) {
      const top = stack.pop();
      if (!top || top.char !== pairs[c]) report(i, `괄호 짝이 맞지 않습니다: ${c}`);
    }
  }
  for (const open of stack) report(open.index, `닫히지 않은 괄호: ${open.char}`);

  for (const m of code.matchAll(/^[ \t]*#import\b[^\n]*/gm)) report(m.index!, `펼치지 않은 #import: ${m[0].trim()}`);

  // 맨 위 선언: fn·struct·const·var·alias
  const functions = new Map<string, number>();
  const structs = new Set<string>();
  const topNames = new Map<string, number>();
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0) {
      const m = /^(fn|struct|const|var(?:<[^>]*>)?|alias|override)\s+([A-Za-z_]\w*)/.exec(code.slice(i, i + 200));
      if (m && (i === 0 || /[\s;}]/.test(code[i - 1]))) {
        const name = m[2];
        if (topNames.has(name)) report(i, `맨 위 이름이 겹칩니다: ${name}`);
        topNames.set(name, i);
        if (m[1] === 'fn') {
          const open = code.indexOf('(', i);
          functions.set(name, splitArgs(code, open).args.length);
        }
        if (m[1] === 'struct') structs.add(name);
        i += m[0].length - 1;
      }
    }
  }

  // 예약어를 이름으로 씀: 선언·인자·struct 칸
  for (const m of code.matchAll(/\b(fn|struct|let|var|const|alias|override)\s+([A-Za-z_]\w*)/g)) {
    if (RESERVED.has(m[2])) report(m.index!, `예약어를 이름으로 썼습니다: ${m[2]}`);
  }
  for (const m of code.matchAll(/(?:[(,]|^)\s*(?:@\w+(?:\([^)]*\))?\s*)*([A-Za-z_]\w*)\s*:\s*[A-Za-z_]/gm)) {
    if (RESERVED.has(m[1])) report(m.index!, `예약어를 이름으로 썼습니다: ${m[1]}`);
  }

  // 부르기: ident( — 선언한 fn·struct·내장·형 생성자만
  for (const m of code.matchAll(/(?<![\w.@])([A-Za-z_]\w*)\s*(<[^>()]*>)?\s*\(/g)) {
    const name = m[1];
    if (/^(fn|if|for|while|switch|return|loop|else|vertex|fragment|compute|location|builtin|group|binding|workgroup_size|interpolate|id|align|size)$/.test(name)) continue;
    const before = code.slice(Math.max(0, m.index! - 4), m.index!);
    if (/fn\s+$/.test(code.slice(Math.max(0, m.index! - 8), m.index!)) || /@\s*$/.test(before)) continue;
    if (functions.has(name)) {
      const open = m.index! + m[0].length - 1;
      const { args } = splitArgs(code, open);
      const want = functions.get(name)!;
      if (args.length !== want) report(m.index!, `${name}의 인자 수가 다릅니다 (${args.length}개, 선언 ${want}개)`);
      continue;
    }
    if (structs.has(name) || BUILTIN_FUNCTIONS.has(name) || TYPE_CONSTRUCTOR.test(name)) continue;
    report(m.index!, `모르는 함수를 부릅니다: ${name}`);
  }

  // 선언하지 않은 이름: 선언(맨 위·let·var·const·인자·struct 칸)과 키워드·형·내장 함수 밖의 이름
  const declared = new Set<string>([...topNames.keys()]);
  for (const d of code.matchAll(/\b(?:let|var|const|override)(?:<[^>]*>)?\s+(\w+)/g)) declared.add(d[1]);
  for (const d of code.matchAll(/(\w+)\s*:\s*(?:@\w+\s*)?[A-Za-z_]/g)) declared.add(d[1]);
  // 속성 괄호 안(`@builtin(position)`, `@interpolate(flat)`)은 이름이 아니다
  const scrubbed = code.replace(/@\w+\s*\([^)]*\)|^[ \t]*#import\b[^\n]*/gm, (a) => a.replace(/[^\n]/g, ' '));
  // 부르는 이름(`ident(`)은 위에서 본다
  for (const t of scrubbed.matchAll(/(?<![\w.@])([A-Za-z_]\w*)(?!\w|\s*(?:<[^>()]*>)?\s*\()/g)) {
    const name = t[1];
    if (declared.has(name) || RESERVED.has(name) || BUILTIN_FUNCTIONS.has(name) || TYPE_OR_ENUM.test(name) || /^(true|false|vertex|fragment|compute)$/.test(name)) continue;
    report(t.index!, `선언하지 않은 이름을 씁니다: ${name}`);
  }

  // 함수마다: let에 다시 넣기, 같은 깊이 겹친 선언
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const bodyStart = code.indexOf('{', m.index!);
    if (bodyStart < 0) continue;
    let d = 0;
    let end = bodyStart;
    for (; end < code.length; end++) {
      if (code[end] === '{') d++;
      else if (code[end] === '}' && --d === 0) break;
    }
    const body = code.slice(bodyStart, end);
    const lets = new Set<string>();
    for (const l of body.matchAll(/\blet\s+(\w+)/g)) lets.add(l[1]);
    for (const a of body.matchAll(/(?<![\w.])(\w+)\s*([+\-*/]?=)(?!=)/g)) {
      const before = body.slice(Math.max(0, a.index! - 6), a.index!);
      if (/(let|var|const)\s+$/.test(before) || /[<>!]$/.test(before)) continue;
      if (lets.has(a[1])) report(bodyStart + a.index!, `${m[1]}: let으로 둔 ${a[1]}에 다시 넣습니다`);
    }
    // 같은 블록 깊이에서 같은 이름 두 번
    const seen = new Map<string, number>();
    let level = 0;
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === '{') {
        level++;
        for (const key of [...seen.keys()]) if (Number(key.split('|')[0]) >= level) seen.delete(key);
      } else if (c === '}') {
        for (const key of [...seen.keys()]) if (Number(key.split('|')[0]) >= level) seen.delete(key);
        level--;
      } else {
        const decl = /^(let|var)\s+(\w+)/.exec(body.slice(i, i + 80));
        // `for (var i …)`의 이름은 그 for 문 안에서만 산다
        if (decl && (i === 0 || /[\s;{(]/.test(body[i - 1])) && !/for\s*\(\s*$/.test(body.slice(Math.max(0, i - 8), i))) {
          const key = `${level}|${decl[2]}`;
          if (seen.has(key)) report(bodyStart + i, `${m[1]}: 같은 블록에서 ${decl[2]}을 두 번 선언합니다`);
          seen.set(key, i);
          i += decl[0].length - 1;
        }
      }
    }
  }
  return problems;
}
