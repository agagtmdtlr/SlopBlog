import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import { SCENE_CREATE_PATH, createScene, createTuningMiddleware, formatLayout, formatScene, formatTerrain, formatTuning, isEditorValueFile, isLocalRequest, tuningTarget } from './save.mjs';

const root = mkdtempSync(join(tmpdir(), 'tuning-'));
mkdirSync(join(root, 'src/content/meadow'), { recursive: true });
mkdirSync(join(root, 'src/content/home/handheld'), { recursive: true });
mkdirSync(join(root, 'src/content/spheres/holo'), { recursive: true });
mkdirSync(join(root, 'src/content/planet'), { recursive: true });
writeFileSync(join(root, 'src/content/planet/layout.json'), '{ "version": 1, "objects": [] }\n');
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('튜닝 저장 경로', () => {
  it('콘텐츠 폴더와 그 한 단계 아래 폴더의 tuning.json만 받는다', () => {
    expect(tuningTarget(root, 'src/content/meadow/tuning.json')).toBe(join(root, 'src/content/meadow/tuning.json'));
    // 메인 페이지의 게임기 보기 (src/content/home/handheld/tuning.json)
    expect(tuningTarget(root, 'src/content/home/handheld/tuning.json')).toBe(join(root, 'src/content/home/handheld/tuning.json'));
    // 구체 들판 안의 홀로그램 들판 (src/content/spheres/holo/tuning.json)
    expect(tuningTarget(root, 'src/content/spheres/holo/tuning.json')).toBe(join(root, 'src/content/spheres/holo/tuning.json'));
    for (const bad of [
      'src/content/meadow/other.json',
      'src/content/../../x/tuning.json',
      'src/lib/save/tuning.json',
      'src/games/snake/tuning.json',
      '/etc/tuning.json',
      'src\\content\\meadow\\tuning.json',
      'src/content/meadow/sub/deeper/tuning.json',
      'src/content/meadow/../tuning.json',
      42,
    ]) {
      expect(() => tuningTarget(root, bad), String(bad)).toThrow(/받지 않는/);
    }
    expect(() => tuningTarget(root, 'src/content/nope/tuning.json')).toThrow(/폴더가 없다/);
  });

  it('배치 파일은 이미 있는 src/content/(home/)<이름>/layout.json만 받는다', () => {
    expect(tuningTarget(root, 'src/content/planet/layout.json')).toBe(join(root, 'src/content/planet/layout.json'));
    expect(() => tuningTarget(root, 'src/content/meadow/layout.json')).toThrow(/배치 파일이 없다|콘텐츠 폴더가 없다/);
    for (const bad of ['src/content/planet/scenes/surface.json', 'src/content/planet/a/layout.json', 'src/content/planet/../layout.json', 'src/lib/x/layout.json']) {
      expect(() => tuningTarget(root, bad), bad).toThrow(/받지 않는/);
    }
  });

  it('지형 파일은 이미 있는 src/content/<이름>/terrain.json만 받는다', () => {
    writeFileSync(join(root, 'src/content/planet/terrain.json'), '{}\n');
    expect(tuningTarget(root, 'src/content/planet/terrain.json')).toBe(join(root, 'src/content/planet/terrain.json'));
    expect(() => tuningTarget(root, 'src/content/meadow/terrain.json')).toThrow(/지형 파일이 없다/);
    for (const bad of ['src/content/home/handheld/terrain.json', 'src/content/planet/../terrain.json', 'src/lib/x/terrain.json']) {
      expect(() => tuningTarget(root, bad), bad).toThrow(/받지 않는/);
    }
    expect(isEditorValueFile('src/content/planet/terrain.json')).toBe(true);
    expect(isEditorValueFile('src/content/planet/other.json')).toBe(false);
  });

  it('지형 파일은 면마다 한 줄이고 길이가 해상도와 맞아야 한다', () => {
    // 해상도 1: 면마다 정점 4개 × 2바이트 = 8바이트 → base64 12글자
    const face = 'AAAAAAAAAAA=';
    const faces = Object.fromEntries(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((name) => [name, face]));
    const text = formatTerrain({ format: 1, resolution: 1, relief: 0.25, faces });
    expect(text.split('\n').slice(0, 6)).toEqual(['{', '  "format": 1,', '  "resolution": 1,', '  "relief": 0.25,', '  "faces": {', `    "px": "${face}",`]);
    expect(JSON.parse(text).faces.nz).toBe(face);
    expect(() => formatTerrain({ format: 1, resolution: 2, relief: 0.25, faces })).toThrow(/맞지 않는다/);
    expect(() => formatTerrain({ format: 1, resolution: 1, relief: 0, faces })).toThrow(/높이 한계/);
    expect(() => formatTerrain({ format: 1, resolution: 1, relief: 0.2, faces: { px: face } })).toThrow(/차례/);
  });

  it('형식 2 지형은 풀어 본 길이가 해상도와 맞아야 한다', () => {
    const packed = (bytes) => deflateRawSync(new Uint8Array(bytes)).toString('base64');
    const faces = Object.fromEntries(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((name) => [name, packed(8)]));
    const text = formatTerrain({ format: 2, resolution: 1, relief: 0.25, steps: 2047, faces });
    expect(text.split('\n').slice(0, 6)).toEqual(['{', '  "format": 2,', '  "resolution": 1,', '  "relief": 0.25,', '  "steps": 2047,', '  "faces": {']);
    expect(() => formatTerrain({ format: 2, resolution: 2, relief: 0.25, steps: 2047, faces })).toThrow(/맞지 않는다/);
    expect(() => formatTerrain({ format: 2, resolution: 1, relief: 0.25, faces })).toThrow(/눈금/);
    expect(() => formatTerrain({ format: 2, resolution: 1, relief: 0.25, steps: 2047, faces: { ...faces, px: 'AAAA' } })).toThrow(/맞지 않는다/);
  });

  it('배치 파일은 들여쓰기 2칸, 수 배열과 작은 객체는 한 줄', () => {
    const scene = { objects: [{ id: 'tv', placement: { latitude: 66, longitude: 180 }, heading: 15, size: [6.6, 6, 5], collides: true }] };
    expect(formatLayout(scene)).toBe(
      [
        '{',
        '  "objects": [',
        '    {',
        '      "id": "tv",',
        '      "placement": { "latitude": 66, "longitude": 180 },',
        '      "heading": 15,',
        '      "size": [6.6, 6, 5],',
        '      "collides": true',
        '    }',
        '  ]',
        '}',
        '',
      ].join('\n'),
    );
    expect(JSON.parse(formatLayout(scene))).toEqual(scene);
    expect(() => formatLayout([])).toThrow(/객체/);
    expect(() => formatLayout({ a: { b: undefined } })).toThrow(/JSON 값/);
  });

  it('JSON은 들여쓰기 2칸, 벡터는 한 줄, 끝 줄바꿈', () => {
    const text = formatTuning({ grass: { saturation: 0.7, wind: [1, 0], on: true, mode: 'soft' } });
    expect(text).toBe('{\n  "grass": {\n    "saturation": 0.7,\n    "wind": [1, 0],\n    "on": true,\n    "mode": "soft"\n  }\n}\n');
    expect(JSON.parse(text).grass.wind).toEqual([1, 0]);
  });

  it('목록 값(스크린 패스 순서)은 이름 글자만, 한 줄로 쓴다', () => {
    const text = formatTuning({ post: { chain: ['lensDistortion', 'filmLook'], none: [] } });
    expect(text).toBe('{\n  "post": {\n    "chain": ["lensDistortion", "filmLook"],\n    "none": []\n  }\n}\n');
    expect(JSON.parse(text).post.chain).toEqual(['lensDistortion', 'filmLook']);
    expect(() => formatTuning({ post: { chain: ['a b'] } })).toThrow(/받지 않는 값/);
    expect(() => formatTuning({ post: { chain: ['a', 1] } })).toThrow(/받지 않는 값/);
  });

  it('페이지 → 키 → 값 꼴이 아니면 받지 않는다', () => {
    expect(() => formatTuning([])).toThrow();
    expect(() => formatTuning({ a: 1 })).toThrow(/객체가 아니다/);
    expect(() => formatTuning({ a: { b: null } })).toThrow(/받지 않는 값/);
    expect(() => formatTuning({ a: { b: [1, 'x'] } })).toThrow(/받지 않는 값/);
    expect(() => formatTuning({ a: { b: Number.NaN } })).toThrow(/받지 않는 값/);
  });

  it('로컬 페이지의 요청만 받는다', () => {
    expect(isLocalRequest({})).toBe(true);
    expect(isLocalRequest({ origin: 'http://localhost:5173' })).toBe(true);
    expect(isLocalRequest({ origin: 'http://127.0.0.1:5174' })).toBe(true);
    expect(isLocalRequest({ origin: 'https://example.com' })).toBe(false);
    expect(isLocalRequest({ origin: 'http://localhost:5173', 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(isLocalRequest({ origin: 'garbage' })).toBe(false);
  });
});

/** 미들웨어를 한 번 부르고 응답을 돌려준다. */
async function call(middleware, { method = 'POST', url = '/__tuning/save', headers = {}, body = '' } = {}) {
  const req = Object.assign(Readable.from([Buffer.from(body)]), { method, url, headers });
  return new Promise((done) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) {
        this.headers[name] = value;
      },
      end(text) {
        done({ status: this.statusCode, body: text ? JSON.parse(text) : undefined });
      },
    };
    middleware(req, res, () => done({ status: 'next' }));
  });
}

describe('튜닝 저장 미들웨어', () => {
  const written = [];
  const middleware = createTuningMiddleware(root, (path) => written.push(path));
  const json = { 'content-type': 'application/json' };

  it('다른 경로는 넘긴다', async () => {
    expect((await call(middleware, { url: '/src/main.ts' })).status).toBe('next');
  });

  it('저장하면 파일을 쓰고 쓰기 전에 알린다', async () => {
    const file = 'src/content/meadow/tuning.json';
    const result = await call(middleware, { headers: json, body: JSON.stringify({ file, values: { grass: { saturation: 0.6 } } }) });
    expect(result.status).toBe(200);
    expect(readFileSync(join(root, file), 'utf8')).toBe('{\n  "grass": {\n    "saturation": 0.6\n  }\n}\n');
    expect(written).toEqual([join(root, file)]);
  });

  it('base가 있으면 바꾼 값만 지금 파일에 얹는다 (그사이 들어온 값을 덮지 않는다)', async () => {
    const file = 'src/content/meadow/tuning.json';
    writeFileSync(join(root, file), formatTuning({ grass: { a: 1, b: 2, added: 3 } }));
    const save = (values, base) => call(middleware, { headers: json, body: JSON.stringify({ file, values, base }) });
    // 편집기는 b = 1, added 없음인 옛 파일을 들고 a만 고쳤다. c는 아직 파일에 없는 새 값이다
    await save({ grass: { a: 9, b: 1, c: 5 } }, { grass: { a: 1, b: 1, c: 4 } });
    expect(JSON.parse(readFileSync(join(root, file), 'utf8'))).toEqual({ grass: { a: 9, b: 2, added: 3, c: 5 } });
  });

  it('배치 파일은 배치 꼴로 쓴다', async () => {
    const file = 'src/content/planet/layout.json';
    const values = { objects: [{ id: 'rocket', placement: { under: 'moon' } }] };
    const result = await call(middleware, { headers: json, body: JSON.stringify({ file, values }) });
    expect(result.status).toBe(200);
    expect(JSON.parse(readFileSync(join(root, file), 'utf8'))).toEqual(values);
  });

  it('잘못된 요청은 거절한다', async () => {
    const body = JSON.stringify({ file: 'src/content/meadow/tuning.json', values: { grass: { a: 1 } } });
    expect((await call(middleware, { method: 'GET' })).status).toBe(405);
    expect((await call(middleware, { headers: { 'content-type': 'text/plain' }, body })).status).toBe(415);
    expect((await call(middleware, { headers: { ...json, origin: 'https://evil.example' }, body })).status).toBe(403);
    expect((await call(middleware, { headers: json, body: '{' })).status).toBe(400);
    const outside = JSON.stringify({ file: 'package.json', values: {} });
    expect((await call(middleware, { headers: json, body: outside })).status).toBe(400);
  });

  it('원래 폴더(main) 서버도 값 파일을 저장한다 (M22)', async () => {
    const onMain = createTuningMiddleware(root, () => {}, { branchOf: () => 'main' });
    const file = 'src/content/meadow/tuning.json';
    const result = await call(onMain, { headers: json, body: JSON.stringify({ file, values: { grass: { saturation: 0.1 } } }) });
    expect(result.status).toBe(200);
    expect(JSON.parse(readFileSync(join(root, file), 'utf8'))).toEqual({ grass: { saturation: 0.1 } });
  });

  it('저장은 브랜치를 묻지 않는다 (끄는 동안 잇달아 와도 git을 띄우지 않게)', async () => {
    let asked = 0;
    const counting = createTuningMiddleware(root, () => {}, { branchOf: () => (asked++, 'feature/x') });
    const file = 'src/content/meadow/tuning.json';
    expect((await call(counting, { headers: json, body: JSON.stringify({ file, values: { grass: { saturation: 0.2 } } }) })).status).toBe(200);
    expect(asked).toBe(0);
    await call(counting, { method: 'GET', url: '/__tuning/info' });
    expect(asked).toBe(1);
  });

  it('info는 작업 폴더와 반영 단추를 쓸지(원래 폴더 main) 알려 준다', async () => {
    const result = await call(middleware, { method: 'GET', url: '/__tuning/info' });
    expect(result).toEqual({ status: 200, body: { root, publish: false } });
    const onMain = createTuningMiddleware(root, () => {}, { branchOf: () => 'main' });
    expect((await call(onMain, { method: 'GET', url: '/__tuning/info' })).body.publish).toBe(true);
  });

  it('반영은 원래 폴더(main) 서버에서만 하고, 실패 까닭을 상태 코드로 알린다', async () => {
    const calls = [];
    const publisher = {
      status: async (_, { fetch }) => ({ files: ['src/content/meadow/tuning.json'], behind: fetch ? 2 : 0 }),
      sync: async (_, { choices }) => ({ moved: true, choices }),
      publish: async () => {
        calls.push('publish');
        if (calls.length > 1) throw Object.assign(new Error('main을 맞추는 중'), { reason: 'busy' });
        return { commit: 'abc', files: ['src/content/meadow/tuning.json'] };
      },
    };
    const onMain = createTuningMiddleware(root, () => {}, { branchOf: () => 'main', publisher });
    const inTask = createTuningMiddleware(root, () => {}, { branchOf: () => 'feature/x', publisher });
    expect((await call(onMain, { method: 'GET', url: '/__tuning/pending' })).body).toEqual({ files: ['src/content/meadow/tuning.json'], behind: 0 });
    expect((await call(onMain, { method: 'GET', url: '/__tuning/pending?fetch' })).body.behind).toBe(2);
    expect((await call(onMain, { url: '/__tuning/sync', body: '{"choices":{"f":{}}}' })).body).toEqual({ moved: true, choices: { f: {} } });
    expect((await call(inTask, { url: '/__tuning/sync' })).status).toBe(403);
    expect((await call(inTask, { method: 'GET', url: '/__tuning/pending' })).body).toEqual({ files: [], behind: 0 });
    expect((await call(inTask, { url: '/__tuning/publish' })).status).toBe(403);
    expect(await call(onMain, { url: '/__tuning/publish' })).toEqual({ status: 200, body: { commit: 'abc', files: ['src/content/meadow/tuning.json'] } });
    expect((await call(onMain, { url: '/__tuning/publish' })).status).toBe(423);
    expect((await call(onMain, { url: '/__tuning/publish', headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect(calls).toEqual(['publish', 'publish']);
  });
});

describe('편집기에서 만드는 씬 (docs/content/scenes.md)', () => {
  const scene = { version: 1, title: '작은 정원', camera: { fovY: 45, position: [6, 4.5, 8], target: [0, 0.5, 0] }, objects: [] };
  const json = { 'content-type': 'application/json' };
  const middleware = createTuningMiddleware(root);
  const create = (body) => call(middleware, { url: SCENE_CREATE_PATH, headers: json, body: JSON.stringify(body) });

  it('씬 파일은 이미 있는 src/content/scenes/<id>/scene.json만 저장한다', () => {
    expect(isEditorValueFile('src/content/scenes/tiny-garden/scene.json')).toBe(true);
    for (const bad of ['src/content/scenes/Tiny/scene.json', 'src/content/scenes/a/b/scene.json', 'src/content/meadow/scene.json', 'src/content/scenes/-x/scene.json']) {
      expect(isEditorValueFile(bad), bad).toBe(false);
    }
    mkdirSync(join(root, 'src/content/scenes/empty-room'), { recursive: true });
    expect(() => tuningTarget(root, 'src/content/scenes/empty-room/scene.json')).toThrow(/씬 파일이 없다/);
  });

  it('씬 파일 꼴은 버전·제목·objects 배열을 본다', () => {
    expect(formatScene(scene)).toBe(formatLayout(scene));
    expect(formatScene({ ...scene, version: 2, materials: [] })).toBe(formatLayout({ ...scene, version: 2, materials: [] }));
    expect(() => formatScene({ ...scene, version: 3 })).toThrow(/형식/);
    expect(() => formatScene({ ...scene, version: 2, materials: {} })).toThrow(/materials/);
    expect(() => formatScene({ ...scene, title: ' ' })).toThrow(/제목/);
    expect(() => formatScene({ ...scene, objects: {} })).toThrow(/objects/);
  });

  it('새 씬은 폴더와 씬 파일을 만든다. 그다음 저장은 그 파일을 고쳐 쓴다', async () => {
    const made = await create({ id: 'tiny-garden', scene, taken: ['home', 'meadow'] });
    expect(made).toEqual({ status: 200, body: { file: 'src/content/scenes/tiny-garden/scene.json', id: 'tiny-garden' } });
    expect(JSON.parse(readFileSync(join(root, 'src/content/scenes/tiny-garden/scene.json'), 'utf8'))).toEqual(scene);
    const values = { ...scene, title: '정원' };
    const saved = await call(middleware, { headers: json, body: JSON.stringify({ file: 'src/content/scenes/tiny-garden/scene.json', values }) });
    expect(saved.status).toBe(200);
    expect(JSON.parse(readFileSync(join(root, 'src/content/scenes/tiny-garden/scene.json'), 'utf8')).title).toBe('정원');
  });

  it('이미 있는 콘텐츠·씬 이름과 틀린 이름은 받지 않는다', async () => {
    expect((await create({ id: 'tiny-garden', scene })).body.error).toMatch(/이미 있는 씬/);
    expect((await create({ id: 'meadow', scene })).body.error).toMatch(/이미 있는 콘텐츠/);
    expect((await create({ id: 'holo', scene, taken: ['holo'] })).body.error).toMatch(/이미 있는 콘텐츠/);
    expect((await create({ id: 'scenes', scene })).body.error).toMatch(/이미 있는 콘텐츠/);
    for (const id of ['A', 'x', '1abc', 'a_b', 'a--b', '../evil', 'a'.repeat(33)]) {
      expect((await create({ id, scene })).status, id).toBe(400);
    }
    expect(() => createScene(root, { id: 'fine', scene: { ...scene, objects: 1 } })).toThrow(/objects/);
  });
});
