# Wish Code fork and migration notes

English | [中文](wish-code.zh.md)

This checkout started at DeepSeek Harness release merge PR #9900 (0.2.3-alpha.4). The legacy Wish Code checkout used for comparison is `hermonai/wishcode` at `b510432`. Both working trees started clean. The inherited CLI help at that revision advertised `dsh` and DeepSeek Harness. The legacy Electron application used its own in-process tools, provider adapters and persistence. The fork uses Cordis registration, profile patches, the existing permission system and event-backed sessions.

## Identity and compatibility

| Surface | Wish Code behavior | How to check |
|---|---|---|
| Source and packaged CLI | `wish-code` launches the existing profile stack. The default home is `~/.wish-code`. The compatibility entry `dsh` keeps `~/.dsh`. A nonblank `DSH_HOME` overrides either default. | Compare both launchers with isolated home directories. Run `pnpm wish-code --help`. |
| Web, PWA, desktop, installer | Web title, installable manifest, sidebar mark, desktop welcome, app icon and installer copy use Wish Code. Desktop keeps the existing language selector and OS preference resolution. | Run `pnpm run verify:wish-brand` and `pnpm run check:i18n`. |
| Model and tools | The system prompt identifies the product as Wish Code from hermon.ai. Provider routes, model IDs, credentials and external protocols retain their actual names. | Inspect the system prompt from a recorded session. |
| Integrations | Existing workspace packages, imports, plugin IDs, profile names, SDKs and session format remain compatible. The package scope is an upstream identifier. Local build inputs use the committed lockfile. | Use the frozen install and build in the root README. |
| Release | Local desktop package settings use the Wish Code name and a separate application identifier. Production update destinations require explicit configuration. Default host telemetry and session uploads are disabled. The fork's release jobs for upstream package namespaces are fenced. | Run the desktop packaging and telemetry tests using their local fixtures. |
| Notices | Upstream copyright, MIT text, vendor notices and historical citations identify their original owners. Reused Wish artwork comes from the hermon.ai legacy repository, whose manifest labels it proprietary. | Review the source inventory below before distributing artwork. |

To reuse a compatible Harness home, stop both applications, make a private copy of the directory at a new location and launch with `DSH_HOME` pointing at that copy. A home may contain credentials and executable plugin configuration. The launcher performs no automatic import or merge. A legacy Wish Code Electron profile uses a different format and has no importer here. Publishing Wish Code under a new package scope, signing installers and configuring a public update channel remain release work.

## Legacy reuse

All source paths below refer to revision `b510432` in the legacy repository.

| Source | Decision and destination | Evidence |
|---|---|---|
| `src/shell/branding/WMark.tsx`, `assets/logo.svg` | Adapt the pixel W to the theme foreground in `packages/client/ui-brand-official/src/client/Brand.tsx`. Use its vector geometry in the app tile. | The default Web composition includes the branding plugin. Desktop and Web share tile artwork via the icon renderer. |
| `assets/wish-wordmark.svg` | Use the wordmark in welcome and documentation artwork. | See `apps/desktop/renderer/assets/welcome-brand.svg` and `website/public/wordmark.svg`. |
| `assets/icon.png`, `assets/wish-wordmark.png`, `build/icon.{png,svg,icns}` | Keep vector originals as the source for new exports. The alternate icon and duplicate rasters are omitted. | `apps/web/scripts/render-app-icons.ts` produces the PWA icons from `apps/desktop/resources/icon.svg`. |
| `assets/hermon-logo.{png,svg}` | Adopt the original vector mark for the parent-brand link in the documentation navigation. Keep the product icon on the launcher and sidebar. | See `website/public/hermon-logo.svg` and the navigation configuration. |
| `electron/native/tools/diff-review.ts`, `electron/native/skills/builtin/code-review.md` | Adapt review checks into the shipped `wish-review` skill. It reports staged and unstaged changes, untracked paths, line counts and bounded hints without including matched line content. | `packages/preset/agent-preset/skills/wish-review/` and its focused tests. |
| `electron/native/project/detect.ts`, Electron tool loop, provider adapters, overlays | Defer the additional project detector and themes. Keep the existing Cordis providers, sandbox, clients and session log. | The headless fixture uses the shipped tool loop to repair a project and run its check. |

## Reproduce the checks

Run from the repository root after installing dependencies. The coding journey creates a disposable Git repository, checks an intentionally failing addition function, repairs it, reruns the check and reads the resulting diff. A scripted provider chooses tool calls. The CLI, file changes, shell checks and review helper execute locally.

```sh
pnpm run verify:wish-brand
pnpm run check:i18n
pnpm exec vitest run packages/preset/agent-preset/tests/wish-review.spec.ts
pnpm exec vitest run --config vitest.e2e.config.ts apps/cli/tests/profiles/headless/tests/wish-review.e2e.ts
pnpm run test:snapshot -t 'apply-patch-update|apply-patch-partial'
```

The review helper exits unsuccessfully on Git failure. A clean report covers its configured checks only. Untracked file contents, business requirements and ordinary test outcomes need separate inspection. The fixture asserts that the original test stays untouched and that the final unstaged diff changes one file with one addition and one deletion.

## Maintenance and evaluation

Track upstream by comparing or merging from the recorded Harness revision on a separate branch. Re-run the build, locale checks, headless fixture and recorded-session replay after each integration. Preserve persisted identifiers and release attribution when resolving conflicts.

For a model comparison, create separate disposable copies of the same starting repository and supply identical defect, feature and constrained-refactor tasks with the same permissions, model version where supported, turn limit and spending limit. Run the same external acceptance checks against each resulting tree, preserve the diff and record retries, interventions, elapsed time and provider-reported usage. The local fixture measures harness behavior. Live-provider costs, competitor results and cross-platform installer behavior require separate runs.
