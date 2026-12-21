# SlopBlog

<!-- Keep scene/content appearance and gameplay descriptions out of the README; technical facts only (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static TypeScript web app that draws its 3D with three.js. Picking a 3D scene on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/SlopBlog/>

- The main page's content list is `src/content/home/contents.json`, and entries most recently refreshed (`updated`) come first. Entries with `hidden: true` are left off the main page but still open by address.
- Controls are keyboard and mouse in a PC browser only; there are no touch controls. The main page also opens on phones and is measured against a 30fps mobile target.
- Play records (scores and progress) are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGPU or WebGL2 support. three.js picks which one to draw with (WebGL2 when WebGPU is missing).

## Tech stack

| Item | Details |
|---|---|
| Rendering | Drawn by [three.js](https://threejs.org/). One `WebGPURenderer` uses WebGPU, or WebGL2 when WebGPU is missing. Shaders are written in TSL (`three/tsl`), and three.js turns them into WGSL or GLSL |
| Physics | [Rapier](https://rapier.rs/) rigid-body physics engine (`@dimforge/rapier3d`, WASM), downloaded only by content that uses it |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | When a change lands on `main`, GitHub Actions runs the asset check (`assets:check`), tests and build, then publishes to GitHub Pages |

There are two runtime dependencies, `three` and `@dimforge/rapier3d`. Rapier is imported only from `src/lib/rapier/`.

### Graphics

```mermaid
flowchart LR
    R["three.js WebGPURenderer<br/>WebGPU or WebGL2 (three.js picks)"] --> layers
    subgraph layers["Content layers: TSL node materials (no hand-written GLSL)"]
        direction TB
        toon["Toon · outline<br/>computed in sRGB"]
        shadow["Light-space depth<br/>(shadows)"] --> pbr["PBR<br/>linear → ACES · AgX"]
    end
    batch["Static batching<br/>one mesh per material"] -.-> layers
    layers --> main["Main target<br/>4× MSAA · internal resolution"]
    main --> post["Post chain<br/>SSAO · DoF · light shafts · bloom · lens<br/>retro · film look · title card"]
    post --> out["Screen<br/>sRGB · pixel ratio ≤ 2"]
    layers -.->|no post| out
    prof["Debug panel (default)<br/>CPU · GPU · memory · sections"] -.-> out
```

three.js handles the GPU APIs, pipelines and shader translation; our code decides the scene, the TSL shader contents, render targets, the post-processing order and when things are redrawn. The full split is in [rendering](docs/engine/rendering.md), section "three.js와 우리 코드의 경계" (in Korean).

More (in Korean): [rendering](docs/engine/rendering.md) · [shading](docs/lib/shading.md) · [screenPass](docs/lib/screenPass.md) · [profiler](docs/lib/profiler.md)

| Address option | What it does |
|---|---|
| `?content=<id>` | Open content directly |
| `?profile=0` / `?profile` | Debug panel (on by default) off / back on |
| `?retro=off` | Drop main page retro post |
| `?post=off` | Drop main page post (title card only) |
| `?batch=off` | Static batching off |
| `?progressive=off` | Compile all props at once |
| `?cache=off` / `clear` / `on` | Resource cache off / clear / on in dev server |
| `?uber=1` | Uber PBR shader on |

## Content structure

All content is a **scene** running on the engine (`runtime/`), each in its own folder and unaware of the others. Layers and steps are in [docs/engine/architecture.md](docs/engine/architecture.md) (in Korean).

```mermaid
flowchart LR
    list["src/content/home/contents.json<br/>content list"] --> home["Main page<br/>content/home/"]
    home -- "pick content" --> main["main.ts<br/>reads the address"]
    main -- "?content=id" --> scenes["content/index.ts<br/>CONTENT_LOADERS"]
    scenes --> scene["content/&lt;scene&gt;/<br/>ContentDefinition"]
    scene -- "registers layers,<br/>post-processing" --> engine["runtime/<br/>scene runtime + renderer"]
    lib["lib/<br/>modules: camera, character, collision,<br/>shared shading, saves, tuning"] -.-> scene
    lib -.-> engine
```

- **Loaded on demand:** only the opened content's code is fetched.
- **Isolated folders:** content, engine and other content never import each other; shared code lives in `lib/` (checked by `src/layers.test.ts`).
- **Testable without a browser:** world state doesn't depend on the GPU or DOM, and three.js is used only in set folders.

| Folder | Contents |
|---|---|
| `src/runtime/` | Runtime: loop, clock, renderer, input, control and start-screen modules |
| `src/content/home/` | Main page and content list (`contents.json`) |
| `src/content/<scene>/` | One scene: world, graphics registration (`graphics/`), TSL shaders (`shaders/`) |
| `src/lib/` | Shared modules: camera, physics, shading engine and post-processing (`shading/`), profiler, and more |
| `src/editor/`, `src/layout/` | Dev-only editor (not in the deployed build) |
| `docs/` | Rules and architecture per feature |

New scenes follow "새 콘텐츠 추가 절차" in [docs/engine/architecture.md](docs/engine/architecture.md); shaders follow [docs/lib/shading.md](docs/lib/shading.md) (both in Korean).

## Assets on Cloudflare R2

Large files such as images, models and videos stay out of git and live in Cloudflare R2. Git holds only the list `assets/manifest.json`, which maps names to files. R2 file names are content hashes (SHA-256), so an uploaded file never changes, and code refers to files by name only, as in `assetUrl('character')`.

```mermaid
flowchart LR
    edit["1. Edit<br/>.assets/local/ (local PC)"] --> promote["2. Promote<br/>assets:promote"]
    promote --> r2[("Upload to R2")]
    promote --> manifest["Commit manifest.json"]
    manifest --> deploy["3. Deploy<br/>fetch from R2 by the list"]
    r2 --> deploy
```

| Step | Where | What happens |
|---|---|---|
| Edit | Local PC | Changed files sit in the local trial spot and the dev server shows them. Nothing goes to R2 |
| Promote | A local session on the owner's PC, which holds the R2 key | `npm run assets:promote -- <name>` uploads the file, then the list change is committed |
| Check and deploy | Cloud sessions, CI | They check and build from the list alone, with no key. Unpromoted files stop the check |

More: [assets/README.md](assets/README.md) (commands) · [docs/tools/assets.md](docs/tools/assets.md) (structure, local trial spot, checks) · [docs/tools/r2.md](docs/tools/r2.md) (keys, operations)

## Local editing tools

An editor attached only to the dev server lets you change values while watching the screen. It is not part of the deployed build.

| What it changes | How to open | Saved to |
|---|---|---|
| Shader, post-processing and material values | `npm run edit [content]` | Save button → `tuning.json` |
| Object placement and the main camera | Objects tab of the same editor | Automatically → `layout.json` |
| Preview of an open PR | `npm run demo -- <PR number>` | Nothing (same build as the site, no editor) |

| Scope of the change | Server | How it reaches `main` |
|---|---|---|
| Value files only | Original folder (`main`) | **main에 반영** (publish to main) button at the bottom of the editor |
| Code as well | Task worktree (`--topic <topic>`) | PR (`npm run task:pr`) |

More: [docs/dev/environments.md](docs/dev/environments.md) (ports, shortcut `npm run launch:shortcut`, PR preview) · [docs/tools/editor.md](docs/tools/editor.md) (usage, publish to main) · [docs/tools/abstractView.md](docs/tools/abstractView.md) (graphics and abstract views)

## Parallel work with agents

Several agent sessions work at the same time. No session pushes to `main` directly (a hook blocks it); each sends its work branch as a PR. The PR workflow checks each PR merged onto the latest `main` and merges them one at a time, so nobody has to order the merges by hand.

```mermaid
flowchart LR
    local["Local session<br/>task:start → worktree"] -- "task:pr" --> pr
    cloud["Cloud session<br/>claude/ branch"] -- "push, PR" --> pr
    pr["PR workflow pr.yml<br/>merge onto latest main → check → push"] -- "conflict or failure" --> back["Session resolves with task:sync and retries"]
    pr -- "passes" --> main["main"]
    editor["Editor<br/>publish to main (value files only)"] --> main
    main --> deploy["Deploy<br/>GitHub Pages"]
```

| Session | Branch and place | How it lands | Procedure |
|---|---|---|---|
| Local (owner's PC) | `feature/…`, `fix/…`, `docs/…`, worktree `../GameBlog-wt/<topic>` | `npm run task:pr` | [workflow.md](docs/dev/workflow.md) · [workflow/pr.md](docs/dev/workflow/pr.md) |
| Cloud (Claude Code on the web) | `claude/<topic>` | Push, then a PR. A non-draft PR merges by itself once checks pass | [cloud.md](docs/dev/cloud.md) |

Hotspots that several sessions edit are covered in [docs/rules.md](docs/rules.md) "병렬 작업" (parallel work), and the merge drivers that resolve conflicts in [docs/dev/workflow/internals.md](docs/dev/workflow/internals.md) "핫스팟과 병합 드라이버" (hotspots and merge drivers), both in Korean. [CLAUDE.md](CLAUDE.md) has the whole flow.

## Getting started

Tested with Node.js 24 (the same version as the deploy workflow).

| Command | What it does |
|---|---|
| `npm ci` | Install dependencies |
| `npm run dev` | Start the dev server |
| `npm test` | All unit tests (Vitest) |
| `npm run build` | Type-check, then build into `dist/` |

With nothing appended to the address, the main page opens. To open a piece of content directly, append `?content=<id>`. Other commands (per-folder tests, assets) are listed in [docs/overview.md](docs/overview.md).

## Documents

All other documents, including the main [README.md](README.md), are written in Korean.

| Document | Contents |
|---|---|
| [docs/overview.md](docs/overview.md) | Concept, tech, commands, folder map, test projects |
| [docs/README.md](docs/README.md) | Document index: rules (`rules.md`), workflow (`dev/`), engine (`engine/`), shared modules (`lib/`), tools (`tools/`), contents (`content/`) |
| [CLAUDE.md](CLAUDE.md) | How to check documents before work, the task workflow, content and asset rules |

Before changing a feature, please check its rule and analysis documents in `docs/README.md` first.
