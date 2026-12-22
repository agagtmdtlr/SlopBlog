// pr·drop 뒤 워크트리와 브랜치를 지우는 떨어진 프로세스 (docs/dev/workflow.md "정리").
// 명령(npm과 node)이 워크트리 안에서 돌면 Windows는 그 폴더를 지우지 못한다. 그 명령이 끝나기를 기다리며 다시 해 본다.
//   node tools/git/cleanup.mjs <원래 폴더> <워크트리> <브랜치> '<옵션 JSON>'
import { join } from 'node:path';
import { appendLog, stateDir, updateLanded } from './state.mjs';
import { removeWorktree } from './task.mjs';

const [mainRoot, path, branch, options = '{}'] = process.argv.slice(2);
const log = join(stateDir(mainRoot), 'cleanup.log');
try {
  // 1분 동안 0.5초마다 다시 해 본다.
  const result = removeWorktree(mainRoot, path, branch, { ...JSON.parse(options), tries: 120, waitMs: 500 });
  if (result.removed) {
    updateLanded(stateDir(mainRoot), (landed) => {
      delete landed[branch];
    });
  }
  appendLog(log, `${branch}: 워크트리 ${result.removed ? '지움' : `못 지움 ${path}${result.reason ? ` (${result.reason})` : ''}`}, 브랜치 ${result.branchDeleted ? '지움' : '남김'}`);
} catch (error) {
  appendLog(log, `${branch}: 정리 실패 ${error.message}`);
}
