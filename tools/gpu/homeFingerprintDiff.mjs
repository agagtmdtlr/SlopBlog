// 메인 페이지 three 길 지문 두 개를 견준다 (tools/gpu/homeScene.gpucheck.ts). 다른 줄만 보인다.
import { readFileSync } from 'node:fs';

const [a, b] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, 'utf8')));
let differ = 0;
for (const key of Object.keys(a)) {
  const left = a[key];
  const right = b[key] ?? [];
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    if (left[i] === right[i]) continue;
    differ++;
    console.log(`${key}[${i}]\n  - ${around(left[i], right[i])}\n  + ${around(right[i], left[i])}`);
  }
}
console.log(differ ? `${differ} lines differ` : 'same');
process.exitCode = differ ? 1 : 0;

/** 처음 다른 곳 둘레만 (긴 줄을 다 보이지 않는다) */
function around(line = '', other = '') {
  let at = 0;
  while (at < line.length && line[at] === other[at]) at++;
  const head = line.slice(0, line.indexOf(' ') > 0 ? Math.min(line.indexOf(' '), 60) : 60);
  return `${head} …${line.slice(Math.max(0, at - 60), at + 140)}`;
}
