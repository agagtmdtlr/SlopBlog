// 브라우저와 그래픽카드 없이 콘텐츠를 그림 파일로 찍는다: npm run shot -- [콘텐츠] [옵션] (docs/dev/shot.md)
// 준비는 한 번 npm run shot:setup. 사이트 번들에는 들지 않는다.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { USAGE, parseShotArgs, summarize } from './shot/args.mjs';

const CHILD = 'GAMEBLOG_SHOT_CHILD';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * 그리기는 따로 띄운 node에서 한다: 프록시 뒤의 클라우드에서는 `fetch`가 프록시를 쓰게 하는 값을 켤 때 줘야 하고,
 * 시각대도 처음부터 정해야 한다. Dawn이 늘 내는 한도 알림은 거른다.
 * Mesa가 기계어로 남긴 셰이더 캐시는 끈다: 클라우드 세션이 다른 CPU로 옮겨 가면 그 명령이 없어 죽고, 아껴 주는 것은 2초 남짓이다.
 */
function relaunch(args) {
  const env = { ...process.env, [CHILD]: '1', TZ: 'Asia/Seoul', NODE_NO_WARNINGS: '1', MESA_SHADER_CACHE_DISABLE: '1' };
  if (process.env.HTTPS_PROXY || process.env.https_proxy) env.NODE_USE_ENV_PROXY = '1';
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { cwd: ROOT, env, stdio: ['ignore', 'inherit', 'pipe'] });
  createInterface({ input: child.stderr }).on('line', (line) => {
    if (!line.startsWith('Warning: maxDynamic')) console.error(line);
  });
  child.on('close', (code, signal) => {
    if (signal) console.error(`그리다가 프로세스가 죽었습니다 (${signal})`);
    process.exit(code ?? 1);
  });
}

async function main(args) {
  const { file, list, ...options } = parseShotArgs(args);
  let skia;
  try {
    skia = await import('@napi-rs/canvas');
  } catch {
    throw new Error('준비가 안 됐습니다. npm run shot:setup을 먼저 돌립니다');
  }
  const [{ createServer }, { assetLoader }, { aliasFonts }] = await Promise.all([import('vite'), import('./shot/assets.mjs'), import('./shot/fonts.mjs')]);
  aliasFonts(skia.GlobalFonts);
  const started = process.hrtime.bigint();
  const server = await createServer({
    root: ROOT,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    // Rapier의 JS와 .wasm은 함께 Vite가 불러야 한다 (docs/lib/rapier.md "함정")
    ssr: { noExternal: [/@dimforge\/rapier3d/], external: ['@napi-rs/canvas', 'webgpu'] },
  });
  const { shoot } = await server.ssrLoadModule('/tools/gpu/shot/run.ts');
  const assets = assetLoader();
  const result = await shoot(skia, { ...options, load: assets.load });
  const out = resolve(ROOT, file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, result.png);
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  process.stdout.write(`${summarize({ out, result, assets, seconds, list })}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) console.log(USAGE);
  else if (!process.env[CHILD]) relaunch(args);
  else {
    // Dawn 장치가 살아 있으면 프로세스가 끝나지 않으므로 직접 끝낸다
    main(args).then(
      () => process.exit(0),
      (error) => {
        process.stderr.write(`${error.message}\n`);
        process.exit(1);
      },
    );
  }
}
