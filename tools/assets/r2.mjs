// Cloudflare R2(S3 호환 API) 올리기·확인·내려받기.
// 업로드 키는 저장소 밖의 키 파일에만 둔다. 저장소에는 그 경로만 적은 로컬 파일(r2-keys-path.local)을 둔다
// (2026-12-01 사용자 결정, 실수로라도 키가 git에 들어가지 않게). 찾는 순서는 findKeysFile에 있다.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { REPO_ROOT, mainCheckoutRoot } from './paths.mjs';

export { REPO_ROOT, mainCheckoutRoot };
/** 키 파일 경로를 적는 로컬 파일 이름. 경로 한 줄만 담는다. git이 무시한다 */
export const KEYS_PATH_FILE = 'r2-keys-path.local';
/** 경로 파일이 없을 때 찾는 기본 키 파일 */
export const DEFAULT_KEYS_FILE = join(homedir(), '.gameblog', 'r2-keys.env');
/** 경로가 폴더를 가리키면 그 안에서 찾는 키 파일 이름 */
export const KEYS_FILE_NAME = 'r2-keys.env';
/** 경로를 바로 주는 환경 변수 (경로 파일보다 먼저 본다) */
export const KEYS_ENV = 'GAMEBLOG_R2_KEYS';

const REQUIRED = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

const HELP = `키 파일을 저장소 밖(예: ${DEFAULT_KEYS_FILE})에 두고, 저장소 폴더의 ${KEYS_PATH_FILE}에 그 경로를 한 줄로 적습니다. assets/README.md를 봅니다.`;

/** 경로가 어떤 git 작업 폴더 안에 있으면 true */
export function insideGitWorkTree(path) {
  let dir = dirname(resolve(path));
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
  try {
    return execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: dir, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'true';
  } catch {
    return false;
  }
}

const isInside = (path, root) => {
  const rel = relative(resolve(root), resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

/** 경로 파일을 읽어 키 파일 경로를 돌려준다. 상대 경로는 경로 파일이 있는 폴더 기준이다 */
export function readKeysPath(pointer) {
  const line = readFileSync(pointer, 'utf8').split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith('#'));
  if (!line) throw new Error(`${pointer}에 키 파일 경로가 없습니다. ${HELP}`);
  return resolve(dirname(pointer), line.replace(/^["']|["']$/g, ''));
}

/** 경로가 폴더면 그 안의 r2-keys.env를 가리킨다 */
function keysFileAt(path) {
  return existsSync(path) && statSync(path).isDirectory() ? join(path, KEYS_FILE_NAME) : path;
}

/**
 * 키 파일 경로를 찾는다. 경로가 폴더면 그 안의 r2-keys.env다.
 * 1. 환경 변수 GAMEBLOG_R2_KEYS
 * 2. 이 작업 폴더의 r2-keys-path.local
 * 3. 주 체크아웃(워크트리면 원래 저장소 폴더)의 r2-keys-path.local
 * 4. 기본 위치 ~/.gameblog/r2-keys.env (있을 때만)
 */
export function findKeysFile({ env = process.env, root = REPO_ROOT, mainRoot = mainCheckoutRoot(root), defaultFile = DEFAULT_KEYS_FILE } = {}) {
  if (env[KEYS_ENV]) return keysFileAt(resolve(env[KEYS_ENV]));
  for (const dir of [root, mainRoot]) {
    if (dir && existsSync(join(dir, KEYS_PATH_FILE))) return keysFileAt(readKeysPath(join(dir, KEYS_PATH_FILE)));
  }
  if (existsSync(defaultFile)) return defaultFile;
  throw new Error(`R2 키 파일을 찾지 못했습니다. ${HELP}`);
}

/** 키 파일이 저장소나 다른 git 작업 폴더 안에 있으면 거절한다 */
export function assertKeysFileOutsideGit(keysFile, roots = [REPO_ROOT, mainCheckoutRoot()]) {
  if (roots.some((root) => root && isInside(keysFile, root)) || insideGitWorkTree(keysFile)) {
    throw new Error(`키 파일 ${keysFile}이 git 작업 폴더 안에 있습니다. 실수로 커밋되지 않게 저장소 밖으로 옮깁니다. ${HELP}`);
  }
}

/** 키 파일을 읽어 R2 설정을 돌려준다. 원본 버킷(`R2_SOURCE_BUCKET`)은 원본 파일을 다룰 때만 필요하다 */
export function r2Config(keysFile = findKeysFile()) {
  assertKeysFileOutsideGit(keysFile);
  if (!existsSync(keysFile)) throw new Error(`키 파일 ${keysFile}이 없습니다. ${HELP}`);
  const values = parseEnv(readFileSync(keysFile, 'utf8'));
  const missing = REQUIRED.filter((name) => !values[name]);
  if (missing.length > 0) throw new Error(`키 파일 ${keysFile}에 ${missing.join(', ')}가 없습니다.`);
  return {
    accountId: values.R2_ACCOUNT_ID,
    accessKeyId: values.R2_ACCESS_KEY_ID,
    secretAccessKey: values.R2_SECRET_ACCESS_KEY,
    bucket: values.R2_BUCKET,
    sourceBucket: values.R2_SOURCE_BUCKET ?? '',
  };
}

export function createR2(config) {
  // 쓸 때 읽는다: 편집기 실행기가 이 파일을 거쳐 가는데, 의존성을 설치하기 전에도 돌아야 한다 (tools/dev/modules.mjs)
  let client = null;
  const send = async (...request) => {
    const { AwsClient } = await import('aws4fetch');
    client ??= new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: 's3',
      region: 'auto',
    });
    return client.fetch(...request);
  };
  const endpoint = `https://${config.accountId}.r2.cloudflarestorage.com`;
  const objectUrl = (bucket, key) => `${endpoint}/${encodeURIComponent(bucket)}/${key.split('/').map(encodeURIComponent).join('/')}`;

  return {
    /** 객체가 있으면 true */
    async exists(bucket, key) {
      const response = await send(objectUrl(bucket, key), { method: 'HEAD' });
      if (response.status === 404) return false;
      if (!response.ok) throw new Error(`HEAD ${bucket}/${key}: ${response.status} ${response.statusText}`);
      return true;
    },
    async put(bucket, key, bytes, headers) {
      const response = await send(objectUrl(bucket, key), { method: 'PUT', body: bytes, headers });
      if (!response.ok) throw new Error(`PUT ${bucket}/${key}: ${response.status} ${await response.text()}`);
    },
    async get(bucket, key) {
      const response = await send(objectUrl(bucket, key));
      if (!response.ok) throw new Error(`GET ${bucket}/${key}: ${response.status} ${response.statusText}`);
      return new Uint8Array(await response.arrayBuffer());
    },
    /** 버킷의 모든 객체: [{ key, size, lastModified(ms) }] (ListObjectsV2, 1000개씩) */
    async list(bucket) {
      const objects = [];
      let token = '';
      do {
        const query = new URLSearchParams({ 'list-type': '2', 'max-keys': '1000' });
        if (token) query.set('continuation-token', token);
        const response = await send(`${endpoint}/${encodeURIComponent(bucket)}?${query}`);
        const xml = await response.text();
        if (!response.ok) throw new Error(`LIST ${bucket}: ${response.status} ${xml}`);
        const page = parseListObjects(xml);
        objects.push(...page.objects);
        token = page.nextToken;
      } while (token);
      return objects;
    },
    async remove(bucket, key) {
      const response = await send(objectUrl(bucket, key), { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new Error(`DELETE ${bucket}/${key}: ${response.status} ${await response.text()}`);
    },
  };
}

const unescapeXml = (text) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

/** ListObjectsV2 응답 XML에서 객체 목록과 다음 쪽 토큰을 꺼낸다 */
export function parseListObjects(xml) {
  const objects = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, body]) => ({
    key: unescapeXml(tag(body, 'Key')),
    size: Number(tag(body, 'Size')),
    lastModified: Date.parse(tag(body, 'LastModified')),
  }));
  const truncated = tag(xml, 'IsTruncated') === 'true';
  return { objects, nextToken: truncated ? unescapeXml(tag(xml, 'NextContinuationToken')) : '' };
}
