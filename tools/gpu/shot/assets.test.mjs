import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256 } from '../../assets/manifest.mjs';
import { writeLocal } from '../../assets/local.mjs';
import { assetLoader, standInPath } from './assets.mjs';

const bytes = (text) => new TextEncoder().encode(text);
const entry = (text) => ({ file: `${sha256(bytes(text))}.glb`, bytes: text.length, kind: 'model' });
const manifest = { baseUrl: 'https://store.example/', assets: { 'room/desk': entry('desk'), 'room/lamp': entry('lamp'), 'room/new': { draft: true, kind: 'model', ext: 'glb' } } };

describe('사진 도구 리소스', () => {
  let home;
  beforeEach(() => (home = mkdtempSync(join(tmpdir(), 'shot-assets-'))));
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const loader = (fetchImpl) => assetLoader({ home, manifest, branch: 'claude/x', fetchImpl });
  const text = async (promise) => new TextDecoder().decode(await promise);
  const standIn = (id, content) => {
    const path = standInPath(home, id, 'glb');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };

  it('저장소에서 받아 해시를 확인하고 캐시에 넣어 다음에는 받지 않는다', async () => {
    const fetchImpl = vi.fn(async () => new Response(bytes('desk')));
    expect(await text(loader(fetchImpl).load('/__assets/room/desk.glb'))).toBe('desk');
    expect(await text(loader(fetchImpl).load('/__assets/room/desk.glb'))).toBe('desk');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('로컬 시험 자리의 파일이 먼저다', async () => {
    writeLocal(home, 'room/desk', 'glb', bytes('고친 책상'), 'claude/x');
    const assets = loader(vi.fn());
    expect(await text(assets.load('/__assets/room/desk.glb'))).toBe('고친 책상');
    expect([...assets.local]).toEqual(['room/desk']);
  });

  it('저장소가 막히면 한 번만 부르고, 다시 만든 파일로 대신하고, 없는 것은 적어 둔다', async () => {
    standIn('room/desk', '다시 만든 책상');
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const assets = loader(fetchImpl);
    const [desk, lamp] = await Promise.allSettled([assets.load('/__assets/room/desk.glb'), assets.load('/__assets/room/lamp.glb')]);
    expect(new TextDecoder().decode(desk.value)).toBe('다시 만든 책상');
    expect(lamp.reason.message).toContain('store.example');
    expect([...assets.standIns]).toEqual(['room/desk']);
    expect([...assets.missing]).toEqual(['room/lamp']);
    expect(assets.blocked).toContain('닿지 못했습니다');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('초안, 모르는 이름, 페이지 밖 주소는 까닭을 알린다', async () => {
    const assets = loader(vi.fn());
    await expect(assets.load('/__assets/room/new.glb')).rejects.toThrow('초안');
    await expect(assets.load('/__assets/room/none.glb')).rejects.toThrow('목록에');
    await expect(assets.load('https://other.example/a.glb')).rejects.toThrow('받지 않는 주소');
    expect(await text(assets.load('data:text/plain;base64,aGk='))).toBe('hi');
  });
});
