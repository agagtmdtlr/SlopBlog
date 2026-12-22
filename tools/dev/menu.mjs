// 실행기 창에서 묻는 일 (docs/dev/environments.md "원클릭 실행")
import { createInterface } from 'node:readline/promises';

/** 바로가기 창이 까닭을 보이기 전에 닫히지 않게 Enter를 기다린다. 터미널이 아니면 그냥 지나간다 */
export async function waitEnter(message) {
  if (!process.stdin.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(message);
  rl.close();
}
