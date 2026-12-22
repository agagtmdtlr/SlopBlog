// 튜닝 저장 (docs/tools/editor.md). 개발 서버의 편집기가 보낸 값을 콘텐츠 폴더의 tuning.json에 쓴다.
// 경로는 src/content/<이름>/tuning.json, 한 단계 아래 src/content/<이름>/<이름>/tuning.json(메인 페이지의 home/handheld, 구체 들판의 spheres/holo)과
// 콘텐츠의 배치 파일 src/content/(home/)<이름>/layout.json(lib/sceneObjects, docs/lib/sceneObjects.md), 지형 높이 파일 src/content/<이름>/terrain.json
// (lib/heightField, docs/lib/heightField.md), 편집기에서 만든 씬 파일 src/content/scenes/<id>/scene.json(lib/sceneFile, docs/content/scenes.md)만 받고,
// 로컬 페이지가 보낸 JSON 요청만 받는다. 새 씬은 /__scene/create로 폴더와 씬 파일을 만든다 (이미 있는 콘텐츠·씬 이름은 받지 않는다).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { mergeValues } from './mergeValues.mjs';

export const SAVE_PATH = '/__tuning/save';
export const INFO_PATH = '/__tuning/info';
export const PENDING_PATH = '/__tuning/pending';
export const PUBLISH_PATH = '/__tuning/publish';
export const SYNC_PATH = '/__tuning/sync';
export const SCENE_CREATE_PATH = '/__scene/create';
/** 콘텐츠 폴더나 그 한 단계 아래 폴더의 튜닝 파일 (`src/content/home/handheld/`, `src/content/spheres/holo/` 같은 것) */
export const TUNING_FILE = /^src\/content\/[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)?\/tuning\.json$/;
/** 콘텐츠의 배치 파일 (`lib/sceneObjects`, 행성 `layout.json` 같은 것). 편집기는 이미 있는 파일만 고쳐 쓴다 */
export const LAYOUT_FILE = /^src\/content\/(home\/)?[A-Za-z0-9_-]+\/layout\.json$/;
/** 콘텐츠의 지형 높이 파일 (`lib/heightField`의 `TerrainFile`, 행성 `terrain.json`). 편집기 지형 도구가 쓰고, 이미 있는 파일만 고쳐 쓴다 */
export const TERRAIN_FILE = /^src\/content\/[A-Za-z0-9_-]+\/terrain\.json$/;
/** 편집기에서 만든 씬 파일 (`lib/sceneFile`). 편집기가 새로 만들고(`createScene`), 저장은 이미 있는 파일만 고쳐 쓴다. 반영은 새 파일도 올린다 */
export const SCENE_FILE = /^src\/content\/scenes\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*\/scene\.json$/;
/** 편집기가 저장하고 "main에 반영"이 올리는 값 파일인가 (튜닝·배치·지형·씬) */
export const isEditorValueFile = (file) => TUNING_FILE.test(file) || LAYOUT_FILE.test(file) || TERRAIN_FILE.test(file) || SCENE_FILE.test(file);
const MAX_BODY = 1024 * 1024;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** 저장소 기준 경로 `file`을 절대 경로로 푼다. 받지 않는 경로면 예외 */
export function tuningTarget(root, file) {
  if (typeof file !== 'string' || !isEditorValueFile(file)) throw new Error(`받지 않는 경로: ${String(file)}`);
  const target = resolve(root, file);
  const rel = relative(resolve(root), target);
  if (rel.startsWith('..') || rel.split(sep).join('/') !== file) throw new Error(`받지 않는 경로: ${file}`);
  const folder = dirname(target);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error(`콘텐츠 폴더가 없다: ${file}`);
  if (LAYOUT_FILE.test(file) && !existsSync(target)) throw new Error(`배치 파일이 없다: ${file}`);
  if (TERRAIN_FILE.test(file) && !existsSync(target)) throw new Error(`지형 파일이 없다: ${file}`);
  if (SCENE_FILE.test(file) && !existsSync(target)) throw new Error(`씬 파일이 없다: ${file}`);
  return target;
}

const isPrimitive = (v) => v === null || typeof v === 'boolean' || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));

/**
 * 배치 파일 내용을 들여쓰기 2칸 JSON(끝 줄바꿈)으로 만든다. 수 배열과 값이 모두 글자·수인 작은 객체(`placement`)는 한 줄에 둔다.
 * 꼴 검사(형식 버전, `objects` 배열, 종류·놓이는 곳)는 콘텐츠가 보내기 전에 한다 (`lib/sceneObjects`의 `writeLayout`). 여기서는 JSON 값인지만 본다.
 */
export function formatLayout(scene) {
  if (!isObject(scene)) throw new Error('배치가 객체가 아니다');
  const check = (v, where, depth) => {
    if (depth > 8) throw new Error(`${where}: 너무 깊다`);
    if (isPrimitive(v)) return;
    if (Array.isArray(v)) return v.forEach((c, i) => check(c, `${where}[${i}]`, depth + 1));
    if (isObject(v)) return Object.entries(v).forEach(([k, c]) => check(c, `${where}.${k}`, depth + 1));
    throw new Error(`${where}: JSON 값이 아니다`);
  };
  check(scene, '배치', 0);
  const inline = (v) =>
    Array.isArray(v) ? `[${v.map((c) => JSON.stringify(c)).join(', ')}]` : `{ ${Object.entries(v).map(([k, c]) => `${JSON.stringify(k)}: ${JSON.stringify(c)}`).join(', ')} }`;
  const flat = (v) => (Array.isArray(v) && v.every((c) => typeof c === 'number')) || (isObject(v) && Object.values(v).every(isPrimitive) && Object.keys(v).length <= 4);
  const write = (v, indent) => {
    if (isPrimitive(v)) return JSON.stringify(v);
    if (flat(v)) return inline(v);
    const pad = '  '.repeat(indent + 1);
    const end = '  '.repeat(indent);
    const lines = Array.isArray(v) ? v.map((c) => pad + write(c, indent + 1)) : Object.entries(v).map(([k, c]) => `${pad}${JSON.stringify(k)}: ${write(c, indent + 1)}`);
    const [open, close] = Array.isArray(v) ? ['[', ']'] : ['{', '}'];
    return lines.length === 0 ? open + close : [open, lines.join(',\n'), end + close].join('\n');
  };
  return `${write(scene, 0)}\n`;
}

const TERRAIN_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/**
 * 지형 높이 파일 내용 (`lib/heightField`의 `TerrainFile`)을 보고 JSON으로 만든다. 면마다 base64 한 줄이라 병합·차이가 면 단위다.
 * 길이가 해상도와 맞는지까지 본다 (면마다 (해상도 + 1)² 정점 × 2바이트).
 */
export function formatTerrain(terrain) {
  if (!isObject(terrain)) throw new Error('지형이 객체가 아니다');
  const { format, resolution, relief, steps, faces } = terrain;
  if (format !== 1 && format !== 2) throw new Error(`지형 형식이 틀렸다: ${JSON.stringify(format)}`);
  if (!Number.isInteger(resolution) || resolution < 1 || resolution > 512) throw new Error(`지형 해상도가 틀렸다: ${JSON.stringify(resolution)}`);
  if (typeof relief !== 'number' || !Number.isFinite(relief) || relief <= 0) throw new Error(`지형 높이 한계가 틀렸다: ${JSON.stringify(relief)}`);
  if (format === 2 && (!Number.isInteger(steps) || steps < 1 || steps > 32767)) throw new Error(`지형 눈금 수가 틀렸다: ${JSON.stringify(steps)}`);
  if (!isObject(faces) || Object.keys(faces).join() !== TERRAIN_FACES.join()) throw new Error(`지형 면은 ${TERRAIN_FACES.join(', ')} 차례다`);
  const bytes = (resolution + 1) ** 2 * 2;
  for (const name of TERRAIN_FACES) {
    const text = faces[name];
    if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error(`지형 면 ${name}이 base64가 아니다`);
    if (!terrainFaceFits(format, text, bytes)) throw new Error(`지형 면 ${name}의 높이가 해상도와 맞지 않는다`);
  }
  const lines = TERRAIN_FACES.map((name) => `    ${JSON.stringify(name)}: ${JSON.stringify(faces[name])}`);
  const head = format === 2 ? `  "format": 2,\n  "resolution": ${resolution},\n  "relief": ${JSON.stringify(relief)},\n  "steps": ${steps},\n` : `  "format": 1,\n  "resolution": ${resolution},\n  "relief": ${JSON.stringify(relief)},\n`;
  return `{\n${head}  "faces": {\n${lines.join(',\n')}\n  }\n}\n`;
}

/** 면 글자가 해상도만큼의 높이를 담는지 (형식 2는 풀어 본다, docs/lib/heightField.md "저장 파일") */
function terrainFaceFits(format, text, bytes) {
  if (format === 1) return text.length === Math.ceil(bytes / 3) * 4;
  try {
    return inflateRawSync(Buffer.from(text, 'base64'), { maxOutputLength: bytes + 1 }).length === bytes;
  } catch {
    return false;
  }
}

/** 값 파일 하나의 저장 꼴 (튜닝·배치·지형) */
export const formatValueFile = (file, values) =>
  LAYOUT_FILE.test(file) ? formatLayout(values) : TERRAIN_FILE.test(file) ? formatTerrain(values) : SCENE_FILE.test(file) ? formatScene(values) : formatTuning(values);

/** 씬 파일 꼴: 배치 파일과 같은 JSON 꼴. 버전(1·2)·제목·`objects`·`materials` 배열만 본다 (나머지 검사는 편집기가 보내기 전에 `lib/sceneFile`이 한다) */
export function formatScene(scene) {
  if (!isObject(scene)) throw new Error('씬이 객체가 아니다');
  if (scene.version !== 1 && scene.version !== 2) throw new Error(`씬 파일 형식이 틀렸다: ${JSON.stringify(scene.version)}`);
  if (scene.materials !== undefined && !Array.isArray(scene.materials)) throw new Error('씬 materials가 배열이 아니다');
  if (typeof scene.title !== 'string' || scene.title.trim() === '' || scene.title.length > 40) throw new Error('씬 제목은 1~40자 글이다');
  if (!Array.isArray(scene.objects)) throw new Error('씬 objects가 배열이 아니다');
  return formatLayout(scene);
}

/** 새 씬 id 꼴 (`lib/sceneFile`의 `isSceneId`와 같다) */
const SCENE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * 새 씬 폴더와 씬 파일을 만든다. 내용(`scene`)은 편집기가 `lib/sceneFile`의 `newSceneFile`로 만들어 보낸다.
 * 이미 있는 콘텐츠 폴더(`src/content/<id>`)·씬 폴더와 같은 이름, 편집기가 넘긴 등록된 콘텐츠 id(`taken`)는 받지 않는다. 돌려주는 것: { file, target, text }
 */
export function createScene(root, { id, scene, taken = [] } = {}) {
  if (typeof id !== 'string' || id.length < 2 || id.length > 32 || !SCENE_ID.test(id)) throw new Error('씬 이름은 영문 소문자로 시작하는 2~32자 (소문자·숫자·하이픈)');
  if (id === 'scenes' || (Array.isArray(taken) && taken.includes(id)) || existsSync(join(root, 'src/content', id))) throw new Error(`이미 있는 콘텐츠 이름이다: ${id}`);
  const folder = join(root, 'src/content/scenes', id);
  if (existsSync(folder)) throw new Error(`이미 있는 씬이다: ${id}`);
  const text = formatScene(scene);
  const file = `src/content/scenes/${id}/scene.json`;
  return { file, target: join(folder, 'scene.json'), text, folder };
}

const isValue = (v) =>
  (typeof v === 'number' && Number.isFinite(v)) ||
  typeof v === 'boolean' ||
  typeof v === 'string' ||
  (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every((c) => typeof c === 'number' && Number.isFinite(c))) ||
  // 목록 값 (스크린 패스 순서 같은 것): 이름 글자만
  (Array.isArray(v) && v.length <= 32 && v.every((c) => typeof c === 'string' && /^[A-Za-z0-9_-]+$/.test(c)));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 페이지 → 키 → 값 꼴인지 보고, 들여쓰기 2칸 JSON(끝 줄바꿈)으로 만든다. 순서는 받은 그대로(스키마 순서)다. */
export function formatTuning(values) {
  if (!isObject(values)) throw new Error('값이 객체가 아니다');
  for (const [page, entries] of Object.entries(values)) {
    if (!isObject(entries)) throw new Error(`${page}: 객체가 아니다`);
    for (const [key, value] of Object.entries(entries)) {
      if (!isValue(value)) throw new Error(`${page}.${key}: 받지 않는 값 ${JSON.stringify(value)}`);
    }
  }
  // 벡터와 목록은 한 줄에 둔다 (git 차이가 작게). 목록의 이름 글자는 따옴표만 풀면 된다 (isValue가 이름 글자만 받는다).
  const text = JSON.stringify(values, (_, v) => (Array.isArray(v) ? `\u0000${JSON.stringify(v)}` : v), 2);
  return `${text.replace(/"\\u0000(\[[^\]]*\])"/g, (_, array) => array.replace(/\\"/g, '"').replace(/,/g, ', '))}\n`;
}

/**
 * 파일에 쓸 값. `base`(편집기가 들고 있는 저장된 값)가 있으면 편집기가 바꾼 값만 지금 파일 위에 얹는다:
 * 편집기가 떠 있는 동안 파일이 최신 main으로 바뀌었어도 옛 값으로 덮지 않는다. 같은 값이 바뀌었으면 방금 고친 쪽을 쓴다.
 */
export function valuesToSave(target, values, base) {
  if (!isObject(base) || !isObject(values) || !existsSync(target)) return values;
  let disk;
  try {
    disk = JSON.parse(readFileSync(target, 'utf8'));
  } catch {
    return values; // 깨진 파일은 편집기 값으로 다시 쓴다
  }
  return isObject(disk) ? mergeValues(base, values, disk, {}, { keepMissing: true }).merged : values;
}

/** 로컬 페이지에서 온 요청인지. Origin이 없으면(같은 출처의 일부 요청) 받는다. */
export function isLocalRequest(headers) {
  if (headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = headers.origin;
  if (origin === undefined) return true;
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function readBody(req) {
  return new Promise((done, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) fail(new Error('본문이 너무 크다'));
      else chunks.push(chunk);
    });
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};

/** 반영 실패 까닭 → HTTP 상태 (tools/tuning/publish.mjs의 PublishError) */
const PUBLISH_STATUS = { busy: 423, conflict: 409, invalid: 400, refused: 403 };

/** 기본 반영 도구: 쓸 때 불러온다 (설정을 읽을 때 git 도구까지 불러오지 않게) */
const defaultPublisher = {
  status: async (root, { fetch }) => {
    const publish = await import('./publish.mjs');
    if (fetch) await publish.fetchInBackground(root);
    return publish.valueStatus(root);
  },
  publish: async (root, options) => (await import('./publish.mjs')).publishValues(root, options),
  sync: async (root, options) => (await import('./publish.mjs')).syncValues(root, options),
};

/**
 * 연결(connect) 미들웨어. `onWrite(absolutePath)`는 파일을 쓰기 직전에 부른다 (플러그인이 그 파일의 HMR을 건너뛰게).
 * 원래 폴더(main) 서버도 값 파일을 저장하고(M22), `/__tuning/pending`·`/__tuning/publish`로 그 변경을 main에 반영하고 `/__tuning/sync`로 최신 main을 받는다.
 * 작업 워크트리 서버는 저장만 하고 반영은 커밋 뒤 npm run task:pr이다.
 */
export function createTuningMiddleware(root, onWrite = () => {}, { branchOf = () => null, publisher = defaultPublisher } = {}) {
  return async (req, res, next) => {
    const [path, query = ''] = (req.url ?? '').split('?');
    if (![SAVE_PATH, INFO_PATH, PENDING_PATH, PUBLISH_PATH, SYNC_PATH, SCENE_CREATE_PATH].includes(path)) return next();
    if (!isLocalRequest(req.headers)) return send(res, 403, { error: '로컬 페이지의 요청만 받는다' });
    // 브랜치는 반영 단추에 쓰는 경로에서만 본다 (저장은 끄는 동안에도 잇달아 오므로 이 일을 하지 않는다)
    const onMain = path === SAVE_PATH ? false : branchOf() === 'main';
    if (path === INFO_PATH || path === PENDING_PATH) {
      if (req.method !== 'GET') return send(res, 405, { error: 'GET만 받는다' });
      // publish: 원래 폴더(main) 서버라 편집기가 반영 단추를 보인다
      if (path === INFO_PATH) return send(res, 200, { root: resolve(root), publish: onMain });
      if (!onMain) return send(res, 200, { files: [], behind: 0 });
      try {
        return send(res, 200, await publisher.status(root, { fetch: new URLSearchParams(query).has('fetch') }));
      } catch (error) {
        return send(res, 500, { error: error.message });
      }
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'POST만 받는다' });
    if (path === PUBLISH_PATH || path === SYNC_PATH) {
      if (!onMain) return send(res, 403, { error: '반영은 원래 폴더(main) 서버에서만 합니다. 작업 워크트리는 커밋 뒤 npm run task:pr' });
      try {
        // 본문은 없거나 { choices }: 같은 값이 양쪽에서 바뀌었을 때 고른 쪽 (파일 → 값 경로 → { take, theirs })
        const text = await readBody(req);
        const { choices } = text ? JSON.parse(text) : {};
        return send(res, 200, await (path === SYNC_PATH ? publisher.sync : publisher.publish)(root, { choices: isObject(choices) ? choices : {} }));
      } catch (error) {
        return send(res, PUBLISH_STATUS[error.reason] ?? 500, { error: error.message, conflicts: error.conflicts });
      }
    }
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
      return send(res, 415, { error: 'application/json만 받는다' });
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (error) {
      return send(res, 400, { error: `본문을 읽지 못했다: ${error.message}` });
    }
    if (path === SCENE_CREATE_PATH) {
      let made;
      try {
        made = createScene(root, body ?? {});
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      mkdirSync(made.folder, { recursive: true });
      writeFileSync(made.target, made.text, 'utf8');
      return send(res, 200, { file: made.file, id: body.id });
    }
    let target;
    let text;
    try {
      target = tuningTarget(root, body?.file);
      // 지형은 면을 통째로 쓴다 (편집기가 들고 있는 높이가 지금 값이다)
      const values = TERRAIN_FILE.test(body.file) ? body.values : valuesToSave(target, body?.values, body?.base);
      text = formatValueFile(body.file, values);
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    onWrite(target);
    writeFileSync(target, text, 'utf8');
    return send(res, 200, { file: body.file, path: join(target) });
  };
}
