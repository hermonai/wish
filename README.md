# Hermon Wish

<img src="apps/web/public/icon-192.png" width="80" height="80" alt="" />

English | [中文](README.zh.md)

Hermon Wish supports local conversations and coding tasks. Give it a task in a workspace, inspect its file and shell actions in the session, and review the resulting changes and check output. The Web UI and headless launcher share a Cordis plugin runtime derived from DeepSeek Harness.

The interface supports English, Simplified Chinese, Japanese, Spanish, French, German, Russian and Portuguese (Brazil).

<a id="run"></a>

## Run from source

Use Node.js 24.22.3 or later in the 24.x series, or Node.js 26.13.1 or later, and pnpm 11.28.5. Review the [developer preview safety notice](SAFETY.md).

```sh
git clone --branch master https://github.com/hermonai/wish.git "$HOME/MapleProjects/wish"
cd "$HOME/MapleProjects/wish"
pnpm install --frozen-lockfile
pnpm run build
export WISH_HOME="$HOME/.wish"
pnpm wish web --no-open
```

Open the loopback URL printed by the launcher. In **Settings → Models**, configure a provider, choose a workspace, and start a session. For a terminal task, use `pnpm wish headless "Run the project tests and report any failures"`. Model requests require a configured provider. [Web UI guide](docs/user/guide/index.md)

Run `pnpm wish:assistant` after building to chat without selecting a repository. Start a trusted local Ollama service with an installed chat model first. The launcher binds to loopback, sets read-only permissions and gives the model no tools. Sessions live in `~/.wish-assistant`. Set `WISH_ASSISTANT_HOME` to use another dedicated home. The Web host still has settings and plugin controls. Keep it private. Use `pnpm wish web` separately for coding.

## Run with local Ollama and Glider

After the build, start Ollama on this machine and install a vision model with tool support. Use a trusted Glider build that supports `mcp --offline`. The launcher looks for the Mac app in a sibling Glider checkout or accepts its executable path in `WISH_GLIDER`.

```sh
pnpm wish:local
pnpm wish:task --permission-mode read-only "Use mcp__glider__rehearse to preview Open Chrome"
```

The Web profile enables **Missions** for worktree candidates, checks, review and the Inbox. Both commands use `~/.wish-local` or `WISH_LOCAL_HOME`. Glider can review a flight, rehearse a goal, analyze supplied text and preview a 3D draft. The offline bridge cannot inspect your desktop or send input. Wish’s other tools retain their own permissions. [Model selection](docs/user/guide/providers.md)

## Compatibility and development

The checkout keeps the `dsh` launcher, workspace package scopes, profile names and session format. Use a dedicated home for Wish. The earlier Wish Electron application stores data in a different format. [Fork and migration notes](docs/wish.md)

For plugin development, start with the [architecture](docs/architecture.md), [development guide](docs/development.md) and [contribution guide](CONTRIBUTING.md).

## Credits

Wish builds on DeepSeek AI’s DeepSeek Harness and the Cordis plugin framework. See the [license](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and [upstream trademark guidance](BRAND_GUIDELINES.md).
