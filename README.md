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

## Install Glide on macOS

After building Wish, run these commands on your Mac. The installer reuses the sibling [Glide](https://github.com/mapleaiorg/glide) checkout or clones a pinned revision. It builds missing components, verifies the app and installs it in `~/Applications/Glide.app`. An existing different build is left in place.

```sh
pnpm wish:install
pnpm wish:voice
```

Keep the Glide checkout for its runtime. Local dictation requires Python 3.12 or 3.13. Install Whisper Small in Glide voice settings. To use another Python environment containing Glide, set `WISH_GLIDE_PYTHON` to its absolute interpreter path.

Start Ollama with a local chat model before running `pnpm wish:voice`. Click the microphone to record, then stop to place the transcript in an editable draft. You can cancel the recording. The model receives the message only when you send it. Text input stays available if local speech is unavailable. Installation grants no system permissions and starts no desktop controller.

## Local coding and task previews

Use `pnpm wish:local` with an installed Ollama model that supports vision and tools. This profile includes Missions. Each tool keeps its own permissions.

```sh
pnpm wish:local
pnpm wish:task --permission-mode read-only "Use mcp__glide__review to preview opening Google Chrome"
```

Wish reaches the desktop through Glide. Open Glide, turn it on and choose a mode in its own window. Then ask in a Wish chat, for example "Ask Glide to open TextEdit". Glide starts in dry-run, which plans the steps and does nothing on the screen. It pauses before risky steps in every mode. Wish can ask for a task, read its status and stop it. It cannot choose the mode, send clicks or keys, or read the screen. If Glide is closed, nothing is sent. While Glide is installed, this profile leaves out the built-in Computer Use.

`mcp__glide__review` checks a list of commands without the app. Set `WISH_GLIDE_REVIEW` to the absolute path of a trusted reviewer to override discovery.

The model stays loaded for 30 minutes after its last reply, and Wish has it read its instructions while the page opens. Wish keeps those instructions, never your messages, in `local-prompt.json` in its home. The default home is `~/.wish-local`. Override it with `WISH_LOCAL_HOME`.

## Compatibility and development

The checkout keeps the `dsh` launcher, workspace package scopes, profile names and session format. Use a dedicated home for Wish. The earlier Wish Electron application stores data in a different format. [Fork and migration notes](docs/wish.md)

For plugin development, start with the [architecture](docs/architecture.md), [development guide](docs/development.md) and [contribution guide](CONTRIBUTING.md).

## Credits

Wish builds on DeepSeek AI’s DeepSeek Harness and the Cordis plugin framework. See the [license](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and [upstream trademark guidance](BRAND_GUIDELINES.md).
