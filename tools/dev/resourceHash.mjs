// 코드로 만드는 리소스의 캐시 키에 들어가는 "그림 코드 해시" (docs/lib/resourceCache.md "키").
// 아래 파일 중 하나라도 바뀌면 해시가 바뀌어 저장된 그림이 옛 것이 되고 다음 방문에 다시 그린다.
// 그림을 만드는 코드(픽셀 루프와 거기서 부르는 도우미)가 든 파일은 여기에 적는다. 인자(색·크기·씨앗)는 부르는 쪽이 키에 넣는다.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const RESOURCE_SOURCES = [
  'src/content/home/handheld/graphics/studentDesk.ts',
  'src/content/home/handheld/deskPaint.ts',
  'src/content/home/handheld/knitPaint.ts',
  'src/content/home/handheld/look/curtainWeave.ts',
  'src/lib/shading/wearMap.ts',
  'src/lib/resourceCache/browserCodec.ts',
  'src/lib/resourceCache/graphics/geometry.ts',
];

export function resourceSourceHash(root = process.cwd(), files = RESOURCE_SOURCES) {
  const hash = createHash('sha1');
  for (const file of files) {
    hash.update(file);
    hash.update(readFileSync(resolve(root, file)));
  }
  return hash.digest('hex').slice(0, 12);
}
