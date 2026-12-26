# SlopBlog

<!-- Keep scene/content appearance and gameplay descriptions out of the README; technical facts only (docs/rules.md "문서"). -->

[![한국어](https://img.shields.io/badge/lang-%ED%95%9C%EA%B5%AD%EC%96%B4-red.svg)](README.md) [![English](https://img.shields.io/badge/lang-English-blue.svg)](README.en.md)

A static TypeScript web app that draws its 3D with WebGPU. Picking a 3D scene on the main page loads only that content's code and runs it in the browser.

**Deployed at:** <https://agagtmdtlr.github.io/SlopBlog/>

- The main page's content list is `src/content/home/contents.json`, and entries most recently refreshed (`updated`) come first. Entries with `hidden: true` are left off the main page but still open by address.
- Content is controlled by keyboard and mouse in a PC browser only. The main page also works by touch on phones and is measured against a 30fps mobile target.
- Play records (scores and progress) are stored in the browser's IndexedDB (`src/lib/save/`). There is no server-side storage.
- Requires a browser with WebGPU support (recent Chrome or Edge, Safari 26 or later, and others). Without WebGPU only a notice is shown; the main page alone opens without graphics.

## Tech stack

| Item | Details |
|---|---|
| Rendering | Calls WebGPU directly (no graphics library). It is split into a gpu layer (`lib/gpu`), a render layer (`lib/render`) and scene data; shaders are written in WGSL |
| Physics | [Rapier](https://rapier.rs/) rigid-body physics engine (`@dimforge/rapier3d`, WASM), downloaded only by content that uses it |
| Language and tools | TypeScript, Vite, Vitest |
| Assets | Cloudflare R2 (see "Assets on Cloudflare R2" below) |
| Deployment | When a change lands on `main`, GitHub Actions runs the asset check (`assets:check`), tests and build, then publishes to GitHub Pages |

There is one runtime dependency, `@dimforge/rapier3d`.

### Graphics

```mermaid
flowchart LR
    R["render layer lib/render<br/>material types · draw list · render graph<br/>(gpu layer lib/gpu → WebGPU)"] --> layers
    subgraph layers["Content scene data: WGSL material types"]
        direction TB
        toon["Toon · outline<br/>computed in sRGB"]
        shadow["Light-space depth<br/>(shadows)"] --> pbr["PBR<br/>linear → ACES · AgX"]
    end
    layers --> main["Main target<br/>4× MSAA · internal resolution"]
    main --> post["Post chain<br/>SSAO · DoF · light shafts · bloom · lens<br/>retro · film look · title card"]
    post --> out["Screen<br/>sRGB · pixel ratio ≤ 2"]
    layers -.->|no post| out
    prof["Debug panel (default)<br/>CPU · GPU · memory · sections"] -.-> out
```

The gpu layer owns the device, resources and pipelines; the render layer owns materials, draw order, render targets and post-processing; content owns its scene data. What each layer does is in [rendering](docs/engine/rendering.md), section "층과 맡는 일" (in Korean).

More (in Korean): [rendering](docs/engine/rendering.md) · [shading](docs/lib/shading.md) · [screenPass](docs/lib/screenPass.md) · [profiler](docs/lib/profiler.md)

| Address option | What it does |
|---|---|
| `?content=<id>` | Open content directly |
| `?profile=0` / `?profile` | Debug panel (on by default) off / back on |
| `?look` | Open the look value panel on the deployed site |
| `?retro=off` | Drop main page retro post |
| `?post=off` | Drop post on the main page (title card stays) and some content |
| `?batch=off` | Turn off static batching on the main page |
| `?quality=low` / `high` | Draw the lighter version (touch default) / the full version (PC default) |
| `?cache=off` / `clear` / `on` | Resource cache off / clear / on in dev server |

## Content structure

All content is a **scene** running on the engine (`runtime/`), each in its own folder and unaware of the others. Layers and steps are in [docs/engine/architecture.md](docs/engine/architecture.md) (in Korean).

```mermaid
flowchart LR
    list["src/content/home/contents.json<br/>content list"] --> home["Main page<br/>content/home/"]
    home -- "pick content" --> main["main.ts<br/>reads the address"]
    main -- "?content=id" --> scenes["content/index.ts<br/>CONTENT_LOADERS"]
    scenes --> scene["content/&lt;scene&gt;/<br/>ContentDefinition"]
    scene -- "registers scenes,<br/>post-processing" --> engine["runtime/<br/>scene runtime + renderer"]
    lib["lib/<br/>modules: camera, character, collision,<br/>shared shading, saves, tuning"] -.-> scene
    lib -.-> engine
```

- **Loaded on demand:** only the opened content's code is fetched.
- **Isolated folders:** content, engine and other content never import each other; shared code lives in `lib/` (checked by `src/layers.test.ts`).
- **Testable without a browser:** world state doesn't depend on the GPU or DOM, and only the gpu layer (`lib/gpu/`) touches `navigator.gpu`.

| Folder | Contents |
|---|---|
| `src/runtime/` | Runtime: loop, clock, renderer, input, control and start-screen modules |
| `src/content/home/` | Main page and content list (`contents.json`) |
| `src/content/<scene>/` | One scene: world, scene building and WGSL material types (`graphics/gpu/`) |
| `src/lib/` | Shared modules: camera, physics, shading engine and post-processing (`shading/`), profiler, and more |
| `src/editor/`, `src/layout/` | Dev-only editor (not in the deployed build) |
| `tools/` | Command tools: editor launch, task workflow, assets, tests |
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
| Object placement and the main camera | Object window of the same editor | Save button → `layout.json` |
| Terrain | `npm run sculpt` | Save button → `terrain.json` |

To look at the same build as the site, without the editor:

| What to see | How to open |
|---|---|
| The current folder (including unpublished editor values) | `npm run view` |
| An open PR | `npm run demo -- <PR number>` |

| Scope of the change | Server | How it reaches `main` |
|---|---|---|
| Value files only | Original folder (`main`) | **main에 반영** (publish to main) button at the bottom of the editor |
| Code as well | Task worktree (`--topic <topic>`) | PR (`npm run task:pr`) |

More: [docs/dev/environments.md](docs/dev/environments.md) (ports, shortcut `npm run launch:shortcut`, build view, PR preview) · [docs/tools/editor.md](docs/tools/editor.md) (usage, publish to main) · [docs/tools/abstractView.md](docs/tools/abstractView.md) (graphics and abstract views)

## Parallel work with agents

Several agent sessions work at the same time. No session pushes to `main` directly (a hook blocks it); each sends its work branch as a PR. The PR workflow checks each PR merged onto the latest `main` and merges them one at a time, so nobody has to order the merges by hand.

```mermaid
flowchart LR
    local["Local session<br/>worktree"] -- "task:pr" --> pr
    cloud["Cloud session<br/>claude/ branch"] -- "push, PR" --> pr
    pr["PR workflow pr.yml<br/>merge onto latest main → check → push"] -- "conflict or failure" --> back["Session resolves with task:sync and retries"]
    pr -- "passes" --> main["main"]
    editor["Editor<br/>publish to main (value files only)"] --> main
    main --> deploy["Deploy<br/>GitHub Pages"]
```

| Session | Branch and place | How it lands | Procedure |
|---|---|---|---|
| Local (owner's PC) | `worktree-…`, `feature/…`, `fix/…`, `docs/…`, worktree `.claude/worktrees/<name>` | `npm run task:pr` | [workflow.md](docs/dev/workflow.md) · [workflow/pr.md](docs/dev/workflow/pr.md) |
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
