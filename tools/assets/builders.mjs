// 스크립트로 만드는 리소스 (docs/tools/assets.md). 만드는 방법(코드)은 git에, 결과는 로컬 시험 자리에 쓴다.
//   npm run assets:build -- <이름>   한 번 만들기 → .assets/local/<이름>.<확장자> (개발 서버가 바로 보여 준다)
//   npm run assets:watch -- <이름>   입력이 바뀔 때마다 다시 만들기
// 마음에 들면 작업 브랜치에서 npm run assets:promote -- <이름>으로 확정한다.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, watch } from 'node:fs';
import { join } from 'node:path';
import { branchSlug } from '../git/state.mjs';
import { writeLocal } from './local.mjs';
import { readManifest } from './manifest.mjs';
import { REPO_ROOT, assetBranch, assetHome } from './paths.mjs';

/** Blender 실행 파일: 환경 변수 BLENDER, 없으면 Windows 기본 설치 폴더의 가장 새 버전, 없으면 PATH의 blender */
export function blenderPath(env = process.env) {
  if (env.BLENDER) return env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  if (existsSync(base)) {
    const versions = readdirSync(base)
      .map((name) => ({ name, version: (/(\d+)\.(\d+)/.exec(name) ?? []).slice(1).map(Number) }))
      .filter(({ name, version }) => version.length === 2 && existsSync(join(base, name, 'blender.exe')))
      .sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1]);
    if (versions.length > 0) return join(base, versions[0].name, 'blender.exe');
  }
  return 'blender';
}

const python = (env = process.env) => env.PYTHON ?? 'python';

/**
 * 리소스 이름 → 만드는 법.
 * - inputs: 바뀌면 다시 만드는 저장소 파일
 * - sources: 입력으로 쓰는 원본 리소스 (npm run assets:pull -- --source로 .assets/sources/에 꺼내 둔다)
 * - ext: 결과 확장자
 * - command(out, sourcePaths, temp): [실행 파일, 인자들]
 */
export const BUILDERS = {
  character: {
    inputs: ['tools/blender/build_character.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python', 'tools/blender/build_character.py', '--', '--out', out]],
  },
  // 메인 페이지 책상의 CRT 모니터 (docs/content/home/crtMonitor.md)
  'handheld/crt-monitor': {
    inputs: ['tools/blender/crtMonitor.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python', 'tools/blender/crtMonitor.py', '--', '--out', out]],
  },
  // 메인 페이지 의자 등받이에 걸친 가디건: 천 시뮬레이션으로 늘어뜨린 모양을 굽는다 (docs/content/home/chair.md "가디건")
  'handheld/chair-cardigan': {
    inputs: ['tools/blender/chairCardigan.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'tools/blender/chairCardigan.py', '--', '--out', out]],
  },
  // 메인 페이지 의자에 앉은 점토 캐릭터: 둥근 덩어리를 복셀 리메시로 빚어 굳힌다 (docs/content/home/chairSitter.md)
  'handheld/chair-sitter': {
    inputs: ['tools/blender/chairSitter.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'tools/blender/chairSitter.py', '--', '--out', out]],
  },
  // 메인 페이지 의자에 앉은 부품 분리형 로봇: 관절 노드에 부품을 달아 굳힌다 (docs/content/home/chairRobot.md)
  'handheld/chair-robot': {
    inputs: ['tools/blender/chairRobot.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'tools/blender/chairRobot.py', '--', '--out', out]],
  },
  // 메인 페이지 침대 위 이불·담요·베개: 천 시뮬레이션으로 떨어뜨린 모양을 굽는다 (docs/content/home/bed.md "이불과 베개")
  'handheld/bed-bedding': {
    inputs: ['tools/blender/bedBedding.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'tools/blender/bedBedding.py', '--', '--out', out]],
  },
  // 메인 페이지 커튼의 70년대 레트로 날염 무늬 (docs/content/home/curtain.md)
  'handheld/curtain-print': {
    inputs: ['tools/textures/curtainPrint.py'],
    sources: [],
    ext: 'jpg',
    command: (out) => [python(), ['tools/textures/curtainPrint.py', '--out', out]],
  },
  // 소시지 캐릭터: Blender 원본의 모디파이어와 표정을 굳혀 GLB로 (docs/content/sausage.md)
  'sausage/model': {
    inputs: ['tools/blender/exportSausage.py'],
    sources: ['sausage-blend'],
    ext: 'glb',
    command: (out, sources) => [blenderPath(), ['--background', '--factory-startup', sources['sausage-blend'], '--python-exit-code', '1', '--python', 'tools/blender/exportSausage.py', '--', '--out', out]],
  },
  // 소시지가 앉는 게이밍 의자 (docs/content/sausage.md "의자 모델")
  'sausage/chair': {
    inputs: ['tools/blender/gamingChair.py'],
    sources: [],
    ext: 'glb',
    command: (out) => [blenderPath(), ['--background', '--factory-startup', '--python-exit-code', '1', '--python', 'tools/blender/gamingChair.py', '--', '--out', out]],
  },
  // Sponza 씬 모델: Khronos glTF Sponza 폴더 묶음(zip)의 그림을 줄여 GLB 하나로 (docs/content/sponza.md)
  'sponza/model': {
    inputs: ['tools/sponza/pack_sponza.py'],
    sources: ['sponza-source'],
    ext: 'glb',
    command: (out, sources, temp) => [python(), ['-I', 'tools/sponza/pack_sponza.py', sources['sponza-source'], out, temp]],
  },
};

function builderOf(id) {
  const builder = BUILDERS[id];
  if (!builder) throw new Error(`${id ?? ''}: 만드는 법이 없습니다. 있는 것: ${Object.keys(BUILDERS).join(', ')} (tools/assets/builders.mjs)`);
  return builder;
}

/** 원본 리소스를 꺼내 둔 경로들. 없으면 받는 법을 알린다 */
function sourcePaths(builder, home) {
  const manifest = readManifest();
  const paths = {};
  for (const id of builder.sources) {
    const entry = manifest.sources[id];
    if (!entry) throw new Error(`원본 ${id}가 목록(sources)에 없습니다`);
    const path = join(home, 'sources', ...id.split('/'), entry.name);
    if (!existsSync(path)) throw new Error(`원본 ${id}가 없습니다: ${path}. npm run assets:pull -- --source로 받습니다`);
    paths[id] = path;
  }
  return paths;
}

/**
 * 한 번 만들어 이 브랜치의 로컬 시험 자리에 넣는다. 다 만든 뒤에 옮겨 개발 서버가 반쯤 쓴 파일을 보지 않게 한다.
 * 중간 결과도 브랜치마다 따로 둔다 (.assets/build/@<브랜치>/<이름>/, M12)
 */
export function buildAsset(id, { home = assetHome(), root = REPO_ROOT, branch = assetBranch({ root }) } = {}) {
  const builder = builderOf(id);
  const temp = join(home, 'build', ...(branch ? [`@${branchSlug(branch)}`] : []), ...id.split('/'));
  mkdirSync(temp, { recursive: true });
  const out = join(temp, `result.${builder.ext}`);
  rmSync(out, { force: true });
  const [program, args] = builder.command(out, sourcePaths(builder, home), temp);
  const started = Date.now();
  const result = spawnSync(program, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw new Error(`${program}을 실행하지 못했습니다: ${result.error.message}`);
  if (result.status !== 0 || !existsSync(out)) throw new Error(`${id}: 만들기 실패 (종료 코드 ${result.status})`);
  const local = writeLocal(home, id, builder.ext, readFileSync(out), branch);
  console.log(`${id} → ${local.path} (${((Date.now() - started) / 1000).toFixed(1)}초)`);
  return local;
}

/** 입력이 바뀔 때마다 다시 만든다 (Ctrl+C로 끝낸다) */
export function watchAsset(id, { home = assetHome(), root = REPO_ROOT, branch = assetBranch({ root }) } = {}) {
  const builder = builderOf(id);
  const run = () => {
    try {
      buildAsset(id, { home, root, branch });
    } catch (error) {
      console.error(error.message);
    }
  };
  run();
  let timer = null;
  const files = [...builder.inputs.map((input) => join(root, input)), ...Object.values(safeSources(builder, home))];
  for (const file of files) {
    watch(file, () => {
      clearTimeout(timer);
      timer = setTimeout(run, 300);
    });
  }
  console.log(`지켜보는 중: ${files.join(', ')}`);
}

function safeSources(builder, home) {
  try {
    return sourcePaths(builder, home);
  } catch {
    return {};
  }
}
