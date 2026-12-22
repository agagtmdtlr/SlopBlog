import { describe, expect, it } from 'vitest';
import type { VertexBufferDesc } from '../../gpu';
import { assembleShader, MaterialRegistry, ShaderLibrary, UNLIT_MATERIAL, type MaterialType, type ShaderFlavor } from '../../render';
import { lintWgsl } from '../../render/testing/wgslLint';
import { SHARED_CHUNKS } from './install';
import { SHARED_MATERIALS } from './materials';

const library = new ShaderLibrary();
for (const chunk of SHARED_CHUNKS) library.register(chunk, true);
const registry = new MaterialRegistry();

/** 표준 지오메트리 흐름 (자리·법선·uv·색)과 인스턴스 흐름 (행렬·색) */
const GEOMETRY: VertexBufferDesc = {
  stride: 48,
  attributes: [
    { semantic: 'position', format: 'float32x3', offset: 0 },
    { semantic: 'normal', format: 'float32x3', offset: 12 },
    { semantic: 'uv', format: 'float32x2', offset: 24 },
    { semantic: 'color', format: 'float32x4', offset: 32 },
  ],
};
const POSITION_ONLY: VertexBufferDesc = { stride: 12, attributes: [{ semantic: 'position', format: 'float32x3', offset: 0 }] };
const INSTANCES: VertexBufferDesc = {
  stepMode: 'instance',
  stride: 76,
  attributes: [
    { semantic: 'instanceMatrix', format: 'float32x4', offset: 0 },
    { semantic: 'instanceColor', format: 'float32x3', offset: 64 },
  ],
};

/** 타입 하나의 변형 조합: 끔, 하나씩 켬, 모두 켬 × 흐름 셋 × 맛 둘 */
function variants(type: MaterialType): { label: string; code: string }[] {
  const entry = registry.register(type);
  const defineSets: string[][] = [[], ...(type.defines ?? []).map((d) => [d]), type.defines ? [...type.defines] : []];
  const streamSets: { label: string; streams: VertexBufferDesc[] }[] = [
    { label: 'mesh', streams: [GEOMETRY] },
    { label: 'position only', streams: [POSITION_ONLY] },
    { label: 'instanced', streams: [GEOMETRY, INSTANCES] },
  ];
  const out: { label: string; code: string }[] = [];
  for (const defines of defineSets)
    for (const { label, streams } of streamSets)
      for (const flavor of ['color', 'depth'] as ShaderFlavor[]) {
        const code = assembleShader({ entry, streams, defines: defines.map((d) => [d, true] as const), library, flavor });
        out.push({ label: `${type.name} [${defines.join(',') || '-'}] ${label} ${flavor}`, code });
      }
  return out;
}

describe('공용 WGSL 조각', () => {
  it('조각마다 펼치면 검사에 걸리는 것이 없다', () => {
    for (const chunk of SHARED_CHUNKS) {
      // 조각만으로는 render 층 머리(frame, 판 광원 그림자 panelShadow)가 없으니 그것을 읽는 조각은 재질 템플릿에서 본다 (아래). 여기서는 괄호·이름·부르기만
      const code = library.expand(`#import ${chunk.name}`);
      const problems = lintWgsl(code).filter((p) => !/frame|panelShadow/.test(p.message));
      expect(problems, chunk.name).toEqual([]);
    }
  });

  it('조각은 한 번만 들어가고, 부르는 조각이 먼저 온다', () => {
    const code = library.expand('#import surface, noise, hash\nfn main() {}');
    expect(code.match(/fn hash3\(/g)?.length).toBe(1);
    expect(code.indexOf('fn hash3(')).toBeLessThan(code.indexOf('fn valueNoise3('));
    expect(code.indexOf('fn valueNoise3(')).toBeLessThan(code.indexOf('fn surfacePattern('));
  });

  it('없는 조각·서로 부르는 조각·다른 글로 다시 등록은 막는다', () => {
    const lib = new ShaderLibrary();
    lib.register({ name: 'a', source: '#import b\nfn a() {}' });
    lib.register({ name: 'b', source: '#import a\nfn b() {}' });
    expect(() => lib.expand('#import a')).toThrow(/서로 부릅니다: a → b → a/);
    expect(() => lib.expand('#import nope')).toThrow(/등록되지 않았습니다/);
    expect(() => lib.register({ name: 'a', source: 'fn other() {}' })).toThrow(/다른 글/);
    lib.register({ name: 'a', source: '#import b\nfn a() {}' });
    lib.register({ name: 'test.local', source: 'fn local() {}' });
    lib.resetContent();
    expect(lib.names).toEqual([]);
  });
});

describe('공용 재질 타입 (툰·외곽선·PBR)', () => {
  for (const type of [...SHARED_MATERIALS, UNLIT_MATERIAL]) {
    it(`${type.name}: 변형·흐름·맛 조합마다 조립한 셰이더가 검사를 통과한다`, () => {
      const all = variants(type);
      expect(all.length).toBeGreaterThan(5);
      for (const { label, code } of all) expect(lintWgsl(code), label).toEqual([]);
    });
  }

  it('PBR은 반투명이면 미리 곱한 알파 반투명 통이고 그림자를 드리우지 않는다. 외곽선은 앞면을 버리고 드리우지 않는다', async () => {
    const { Material } = await import('../../scene');
    const { materialState } = await import('../../render');
    const pbr = SHARED_MATERIALS.find((t) => t.name === 'pbr')!;
    expect(materialState(pbr, new Material('pbr', { opacity: 0.5 }))).toMatchObject({ bucket: 'transparent', blend: 'premultiplied', depthWrite: false, castShadow: false });
    expect(materialState(pbr, new Material('pbr'))).toMatchObject({ bucket: 'opaque', castShadow: true, cull: 'back' });
    expect(materialState(pbr, new Material('pbr').define('DOUBLE_SIDED', true))).toMatchObject({ cull: 'none' });
    const toon = SHARED_MATERIALS.find((t) => t.name === 'toon')!;
    expect(materialState(toon, new Material('toon'))).toMatchObject({ cull: 'back' });
    expect(materialState(toon, new Material('toon').define('DOUBLE_SIDED', true))).toMatchObject({ cull: 'none' });
    const outline = SHARED_MATERIALS.find((t) => t.name === 'outline')!;
    expect(materialState(outline, new Material('outline'))).toMatchObject({ cull: 'front', castShadow: false });
  });
});

describe('콘텐츠 막 PBR (pbrCoatMaterial)', () => {
  it('PBR 값·자리 뒤에 막 값·자리를 붙이고, 막 함수를 넣은 셰이더가 변형마다 검사를 통과한다. 막 없는 PBR은 그대로 돌려주는 막을 쓴다', async () => {
    const { pbrCoatMaterial, PBR_MATERIAL } = await import('./materials');
    const coat = pbrCoatMaterial({
      name: 'test.coat',
      params: [{ name: 'tint', type: 'vec3f', default: [1, 0, 0] }],
      textures: [{ name: 'pattern' }],
      coat: 'fn pbrCoat(surface: CoatSurface, input: VertexOut, world: vec3f, normal: vec3f) -> CoatSurface {\n  return CoatSurface(surface.base * material.tint, surface.roughness, surface.metallic, surface.normal);\n}',
    });
    expect(coat.params.map((p) => p.name).slice(-1)).toEqual(['tint']);
    expect(coat.params.length).toBe(PBR_MATERIAL.params.length + 1);
    expect(coat.textures!.map((t) => t.name).slice(-1)).toEqual(['pattern']);
    expect(coat.shader).toContain('material.tint');
    expect(coat.shader).not.toContain('//#coat');
    expect(PBR_MATERIAL.shader).toContain('return surface;');
    expect(coat.state).toBe(PBR_MATERIAL.state);
    for (const { label, code } of variants(coat)) expect(lintWgsl(code), label).toEqual([]);
  });
});

describe('WGSL 검사', () => {
  it('흔한 오타를 잡는다', () => {
    const messages = (code: string) => lintWgsl(code).map((p) => p.message);
    expect(messages('fn f() -> f32 { return mixx(1.0, 2.0, 0.5); }')).toEqual(['모르는 함수를 부릅니다: mixx']);
    expect(messages('fn g(a: f32) -> f32 { return a; }\nfn f() -> f32 { return g(1.0, 2.0); }')).toEqual(['g의 인자 수가 다릅니다 (2개, 선언 1개)']);
    expect(messages('fn f() { let filter = 1.0; }')).toEqual(['예약어를 이름으로 썼습니다: filter']);
    expect(messages('fn f() { let a = 1.0; a = 2.0; }')).toEqual(['f: let으로 둔 a에 다시 넣습니다']);
    expect(messages('fn f() { var a = 1.0; var a = 2.0; }')).toEqual(['f: 같은 블록에서 a을 두 번 선언합니다']);
    expect(messages('fn f() { if (true) { }')).toEqual(['닫히지 않은 괄호: {']);
    expect(messages('fn f() {}\nfn f() {}')).toEqual(['맨 위 이름이 겹칩니다: f']);
    expect(messages('#import hash\nfn f() {}')).toEqual(['펼치지 않은 #import: #import hash']);
    // 괜찮은 것: for 문마다 같은 이름, 형 인자 쉼표, struct 생성자, 비교
    expect(messages('struct S { a: f32, b: f32 }\nfn f() -> f32 { for (var i = 0; i < 2; i++) {} for (var i = 0; i < 3; i++) {} let s = S(1.0, 2.0); let arr = array<f32, 2>(1.0, 2.0); var x = 0.0; x += select(0.0, 1.0, s.a <= s.b); return x + arr[0]; }')).toEqual([]);
  });
});
