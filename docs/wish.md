# Wish fork and migration notes

English | [中文](wish.zh.md)

This checkout started at DeepSeek Harness release merge PR #9900 (0.2.3-alpha.4). The legacy Wish checkout used for comparison is `hermonai/wishcode` at `b510432`. Both working trees started clean. The inherited CLI help at that revision advertised `dsh` and DeepSeek Harness. The legacy Electron application used its own in-process tools, provider adapters and persistence. The fork uses Cordis registration, profile patches, the existing permission system and event-backed sessions.

Use `~/MapleProjects/wish` for the canonical checkout of `https://github.com/hermonai/wish.git`. Hermon Wish keeps the short name Wish for existing launchers.

Run `pnpm wish:assistant` after building to chat without selecting a repository. Start a trusted local Ollama service with an installed chat model first. The launcher binds to loopback, sets read-only permissions and gives the model no tools. Sessions live in `~/.wish-assistant`. Set `WISH_ASSISTANT_HOME` to use another dedicated home. The Web host still has settings and plugin controls. Keep it private. Use `pnpm wish web` separately for coding.

## Identity and compatibility

| Surface | Wish behavior | How to check |
|---|---|---|
| Source and packaged CLI | `wish` launches the existing profile stack. The default home is `~/.wish`. The compatibility entry `dsh` keeps `~/.wish`. A nonblank `WISH_HOME` overrides either default. | Compare both launchers with isolated home directories. Run `pnpm wish --help`. |
| Web, PWA, desktop, installer | Web title, installable manifest, sidebar mark, desktop welcome, app icon and installer copy use Wish. Desktop keeps the existing language selector and OS preference resolution. | Run `pnpm run verify:wish-brand` and `pnpm run check:i18n`. |
| Model and tools | The system prompt identifies the product as Wish from hermon.ai. Provider routes, model IDs, credentials and external protocols retain their actual names. | Inspect the system prompt from a recorded session. |
| Integrations | Existing workspace packages, imports, plugin IDs, profile names, SDKs and session format remain compatible. The package scope is an upstream identifier. Local build inputs use the committed lockfile. | Use the frozen install and build in the root README. |
| Release | Local desktop package settings use the Wish name and a separate application identifier. Production update destinations require explicit configuration. Default host telemetry and session uploads are disabled. The fork's release jobs for upstream package namespaces are fenced. | Run the desktop packaging and telemetry tests using their local fixtures. |
| Notices | Upstream copyright, MIT text, vendor notices and historical citations identify their original owners. Reused Wish artwork comes from the hermon.ai legacy repository, whose manifest labels it proprietary. | Review the source inventory below before distributing artwork. |

To reuse a compatible Harness home, stop both applications, make a private copy of the directory at a new location and launch with `WISH_HOME` pointing at that copy. A home may contain credentials and executable plugin configuration. The launcher performs no automatic import or merge. A legacy Wish Electron profile uses a different format and has no importer here. Publishing Wish under a new package scope, signing installers and configuring a public update channel remain release work.

The supplied purple Wish icon is the primary artwork across Web, Desktop, installers and documentation. The pixel wordmark is reserved for CLI decoration or optional backgrounds. See the [home migration guide](upgrade-guide/v0.2.3-alpha.4/wish-home/guide.md).

## Legacy reuse

All source paths below refer to revision `b510432` in the legacy repository.

| Source | Decision and destination | Evidence |
|---|---|---|
| `assets/wish-wordmark.svg` | Retain for optional CLI or decorative backgrounds only. | Main product surfaces use the supplied Wish icon. |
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
