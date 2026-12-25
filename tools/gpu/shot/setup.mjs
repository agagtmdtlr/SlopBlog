// 사진 도구의 준비: npm run shot:setup (docs/dev/shot.md "준비"). 여러 번 돌려도 된 것은 건너뛴다.
//   1. npm 패키지(webgpu, @napi-rs/canvas, 제목 글꼴)를 `--no-save`로 깐다. 저장소 의존성은 그대로다
//   2. 리눅스에 소프트웨어 Vulkan(lavapipe)과 대신할 글꼴을 apt로 깐다
//   3. 리소스 저장소(R2)에 닿지 않으면, 저장소의 스크립트로 만들 수 있는 리소스를 다시 만들어 `.assets/shot/`에 둔다
// --quick: 오래 걸리는 천 시뮬레이션(이불, 가디건)을 뺀다
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDERS } from '../../assets/builders.mjs';
import { readManifest } from '../../assets/manifest.mjs';
import { assetHome } from '../../assets/paths.mjs';
import { standInPath } from './assets.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const NPM = ['webgpu@0.6.2', '@napi-rs/canvas@1.2.1', '@fontsource-variable/fraunces@5', '@fontsource/caveat@5'];
const APT = ['mesa-vulkan-drivers', 'fonts-liberation', 'fonts-inter', 'fonts-comic-neue'];
const PIP = ['bpy==5.2.6', 'fonttools', 'brotli', 'numpy', 'pillow'];
const LAVAPIPE = '/usr/share/vulkan/icd.d/lvp_icd.json';
/** 다시 만들 수 있는 모델과 그림 (만드는 법은 `tools/assets/builders.mjs`). 원본 파일이 드는 것은 못 만든다 */
const REBUILD = ['handheld/crt-monitor', 'handheld/curtain-print', 'sausage/chair', 'character', 'handheld/chair-cardigan', 'handheld/bed-bedding'];
const SLOW = new Set(['handheld/chair-cardigan', 'handheld/bed-bedding']);

function run(program, args, options = {}) {
  const result = spawnSync(program, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.status !== 0) throw new Error(`${program} ${args.slice(0, 3).join(' ')} 실패: ${(result.stderr || result.error?.message || '').trim().split('\n').slice(-3).join(' ')}`);
  return result.stdout;
}

function installPackages() {
  run('npm', ['install', '--no-save', '--no-audit', '--no-fund', ...NPM]);
  console.log(`npm: ${NPM.join(', ')}`);
}

function installSystem() {
  if (process.platform !== 'linux') return console.log('리눅스가 아니라 apt 준비를 건너뜁니다 (그래픽카드의 Vulkan·Metal·D3D12를 씁니다)');
  const missing = APT.filter((name) => spawnSync('dpkg', ['-s', name], { stdio: 'ignore' }).status !== 0);
  if (missing.length > 0) {
    const root = process.getuid?.() === 0 ? [] : ['sudo'];
    const apt = (...args) => run([...root, 'apt-get'][0], [...root, 'apt-get', ...args].slice(1));
    apt('update');
    apt('install', '-y', '--no-install-recommends', ...missing);
  }
  if (!existsSync(LAVAPIPE)) throw new Error(`소프트웨어 Vulkan이 없습니다 (${LAVAPIPE})`);
  console.log(`apt: ${APT.join(', ')}`);
}

/** 리소스 저장소에 닿나. 프록시를 쓰는 값은 node를 띄울 때 줘야 해서 따로 띄워 묻는다 */
function storageReachable() {
  const manifest = readManifest();
  const url = manifest.baseUrl + Object.values(manifest.assets).find((entry) => entry.file).file;
  const env = { ...process.env, NODE_NO_WARNINGS: '1', ...(process.env.HTTPS_PROXY ? { NODE_USE_ENV_PROXY: '1' } : {}) };
  return spawnSync(process.execPath, ['-e', 'fetch(process.argv[1],{method:"HEAD"}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))', url], { env, timeout: 30_000 }).status === 0;
}

/** 만드는 스크립트(`inputs`)보다 새 결과가 있으면 그대로 두고, 아니면 만든 뒤 제자리로 옮긴다 (반쯤 쓴 파일을 쓰지 않게) */
async function produce(home, id, ext, make, inputs = []) {
  const out = standInPath(home, id, ext);
  const newest = Math.max(0, ...inputs.map((file) => statSync(join(ROOT, file)).mtimeMs));
  if (existsSync(out) && statSync(out).mtimeMs >= newest) return console.log(`${id}: 있음`);
  const temp = `${out.slice(0, -(ext.length + 1))}.making.${ext}`;
  mkdirSync(dirname(out), { recursive: true });
  const started = Date.now();
  try {
    await make(temp);
    renameSync(temp, out);
    console.log(`${id}: 만듦 (${((Date.now() - started) / 1000).toFixed(0)}초)`);
  } catch (error) {
    rmSync(temp, { force: true });
    console.warn(`${id}: 만들지 못했습니다. 그림에서 빠집니다 (${error.message})`);
  }
}

function runAsync(program, args) {
  return new Promise((done, fail) => {
    const child = spawn(program, args, { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'] });
    let tail = '';
    child.stderr.on('data', (chunk) => (tail = (tail + chunk).slice(-400)));
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(tail.trim().split('\n').at(-1) || `종료 코드 ${code}`))));
  });
}

/** 제목 글꼴: 같은 글꼴의 npm 판을 사이트 리소스와 같은 축 값으로 굳힌다 (docs/lib/titleCard.md) */
const FREEZE_FRAUNCES = `
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
font = instancer.instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 900, "SOFT": 100, "opsz": 144, "WONK": 0})
font.flavor = "woff2"
font.save(sys.argv[2])
`;

async function rebuildAssets(quick) {
  const home = assetHome();
  const venv = join(home, 'shot', 'venv');
  const python = join(venv, 'bin', 'python');
  if (!existsSync(python)) run('python3', ['-m', 'venv', venv]);
  run(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', ...PIP]);
  console.log(`pip: ${PIP.join(', ')}`);
  // builders.mjs가 부르는 Blender 자리에 bpy 실행기를 둔다
  const blender = join(home, 'shot', 'blender');
  writeFileSync(blender, `#!/bin/sh\nexec "${python}" "${join(ROOT, 'tools/gpu/shot/bpyBlender.py')}" "$@"\n`, { mode: 0o755 });
  Object.assign(process.env, { BLENDER: blender, PYTHON: python });
  await Promise.all([
    produce(home, 'fonts/fraunces-soft-black', 'woff2', (out) => runAsync(python, ['-I', '-c', FREEZE_FRAUNCES, 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2', out])),
    produce(home, 'fonts/caveat-semibold', 'woff2', async (out) => copyFileSync(join(ROOT, 'node_modules/@fontsource/caveat/files/caveat-latin-600-normal.woff2'), out)),
    ...REBUILD.filter((id) => !quick || !SLOW.has(id)).map((id) => produce(home, id, BUILDERS[id].ext, (out) => runAsync(...BUILDERS[id].command(out, {}, dirname(out))), BUILDERS[id].inputs)),
  ]);
}

async function main() {
  installPackages();
  installSystem();
  if (storageReachable()) console.log('리소스 저장소: 닿음 (사이트와 같은 파일을 받아 씁니다)');
  else {
    console.log('리소스 저장소: 닿지 않음. 만들 수 있는 것을 다시 만듭니다 (이불과 가디건은 3~4분)');
    await rebuildAssets(process.argv.includes('--quick'));
  }
  console.log('준비 끝: npm run shot');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
