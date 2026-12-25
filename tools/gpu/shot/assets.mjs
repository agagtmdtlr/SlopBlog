// 사진 도구가 페이지에 내주는 리소스 (docs/dev/shot.md "리소스"). 개발 서버의 /__assets/와 같은 차례로 찾고, 끝에 대신 쓰는 파일을 본다:
// 로컬 시험 자리(브랜치 → 공용) → 캐시 → R2에서 받아 캐시에 → `.assets/shot/`(준비 명령이 저장소 스크립트로 다시 만든 것).
// 못 찾은 것은 `missing`에 적고 예외를 던진다 (페이지는 그 리소스 없이 그린다).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { storeVerified } from '../../assets/cli.mjs';
import { findLocalFor } from '../../assets/local.mjs';
import { DEV_PREFIX, isDraft, readManifest } from '../../assets/manifest.mjs';
import { assetBranch, assetHome } from '../../assets/paths.mjs';
import { parseAssetPath } from '../../assets/vitePlugin.mjs';

// 페이지를 흉내 내면 전역 fetch가 페이지 것으로 바뀌므로 먼저 잡아 둔다
const nodeFetch = globalThis.fetch;

/** 대신 쓰는 파일 자리. 시험 자리(local/)에 두지 않아 `assets:status`와 확정에 섞이지 않는다 */
export const standInPath = (home, id, ext) => join(home, 'shot', ...id.split('/')) + `.${ext}`;

export function assetLoader({ home = assetHome(), manifest = readManifest(), branch = assetBranch(), fetchImpl = (url) => nodeFetch(url) } = {}) {
  /** 못 받은 리소스 이름 */
  const missing = new Set();
  /** 다시 만든 파일로 대신한 리소스 이름 */
  const standIns = new Set();
  /** 로컬 시험 자리에서 쓴 리소스 이름 */
  const local = new Set();
  /** 저장소에 닿지 못한 까닭. 한 번 막히면 더 부르지 않는다 (클라우드의 네트워크 설정) */
  let blocked = null;
  /** 첫 받기. 닿는지 알 때까지 나머지는 기다린다 */
  let first = null;

  async function download(entry) {
    if (!first) return (first = receive(entry));
    await first.catch(() => {});
    if (blocked) throw new Error(blocked);
    return receive(entry);
  }

  async function receive(entry) {
    let response;
    try {
      response = await fetchImpl(manifest.baseUrl + entry.file);
    } catch (error) {
      blocked = `리소스 저장소(${new URL(manifest.baseUrl).host})에 닿지 못했습니다`;
      throw new Error(blocked, { cause: error });
    }
    if (!response.ok) throw new Error(`${entry.file}: ${response.status}`);
    storeVerified(home, entry, new Uint8Array(await response.arrayBuffer()));
  }

  async function read(id, ext) {
    const entry = manifest.assets[id];
    if (!entry) throw new Error(`리소스 목록에 ${id}가 없습니다`);
    const own = findLocalFor(home, id, branch);
    if (own) {
      local.add(id);
      return readFileSync(own.path);
    }
    if (isDraft(entry)) throw new Error(`${id}는 초안인데 로컬 파일이 없습니다`);
    const cached = join(home, entry.file);
    try {
      if (!existsSync(cached)) await download(entry);
      return readFileSync(cached);
    } catch (error) {
      const path = standInPath(home, id, ext);
      if (!existsSync(path)) throw error;
      standIns.add(id);
      return readFileSync(path);
    }
  }

  return {
    missing,
    standIns,
    local,
    get blocked() {
      return blocked;
    },
    async load(url) {
      const path = decodeURIComponent(url);
      if (path.startsWith('data:')) return Buffer.from(path.slice(path.indexOf(',') + 1), /^data:[^,]*;base64,/.test(path) ? 'base64' : 'utf8');
      const parsed = path.startsWith(DEV_PREFIX) ? parseAssetPath(path.slice(DEV_PREFIX.length)) : null;
      if (!parsed) throw new Error(`사진 도구가 받지 않는 주소입니다: ${url}`);
      try {
        return await read(parsed.id, parsed.ext);
      } catch (error) {
        missing.add(parsed.id);
        throw error;
      }
    },
  };
}
