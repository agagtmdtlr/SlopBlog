// 메인 페이지 three 길 지문 두 개를 견준다 (tools/gpu/homeScene.gpucheck.ts). 다른 줄만 보인다.
import { readFileSync } from 'node:fs';

const [a, b] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, 'utf8')));
let differ = 0;
let rounding = 0;
/** 지오메트리 비트 해시를 빼고 1e-5 반올림 해시만 남긴다 */
const loose = (line = '') => line.replace(/:[0-9a-f]{12}~/g, ':~');
for (const key of Object.keys(a)) {
  const left = a[key];
  const right = b[key] ?? [];
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    if (left[i] === right[i]) continue;
    if (loose(left[i]) === loose(right[i])) {
      rounding++;
      continue;
    }
    differ++;
    console.log(`${key}[${i}]\n  - ${around(left[i], right[i])}\n  + ${around(right[i], left[i])}`);
  }
}
if (rounding) console.log(`${rounding} lines differ only in float32 rounding of vertices (under 1e-5)`);
console.log(differ ? `${differ} lines differ` : 'same');
process.exitCode = differ ? 1 : 0;

/** 처음 다른 곳 둘레만 (긴 줄을 다 보이지 않는다) */
function around(line = '', other = '') {
  let at = 0;
  while (at < line.length && line[at] === other[at]) at++;
  const head = line.slice(0, line.indexOf(' ') > 0 ? Math.min(line.indexOf(' '), 60) : 60);
  return `${head} …${line.slice(Math.max(0, at - 60), at + 140)}`;
}
