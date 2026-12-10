# Wish Code

<img src="apps/web/public/icon-192.png" width="80" height="80" alt="" />

English | [中文](README.zh.md)

Wish Code is a coding agent from hermon.ai. Give it a task in a workspace, inspect its file and shell actions in the session, and review the resulting changes and check output. The Web UI and headless launcher share a Cordis plugin runtime derived from DeepSeek Harness.

The interface supports English, Simplified Chinese, Japanese, Spanish, French, German, Russian and Portuguese (Brazil).

<a id="run"></a>

## Run from source

Use Node.js 24.22.3 or later in the 24.x series, or Node.js 26.13.1 or later, and pnpm 11.28.5. Review the [developer preview safety notice](SAFETY.md).

```sh
git clone --branch master https://github.com/hermonai/wish-code.git
cd wish-code
pnpm install --frozen-lockfile
pnpm run build
export DSH_HOME="$HOME/.wish-code"
pnpm wish-code web --no-open
```

Open the loopback URL printed by the launcher. In **Settings → Models**, configure a provider, choose a workspace, and start a session. For a terminal task, use `pnpm wish-code headless "Run the project tests and report any failures"`. Model requests require a configured provider. [Web UI guide](docs/user/guide/index.md)

## Compatibility and development

The checkout keeps the `dsh` launcher, workspace package scopes, profile names and session format. Use a dedicated home for Wish Code. The earlier Wish Code Electron application stores data in a different format. [Fork and migration notes](docs/wish-code.md)

For plugin development, start with the [architecture](docs/architecture.md), [development guide](docs/development.md) and [contribution guide](CONTRIBUTING.md).

## Credits

Wish Code builds on DeepSeek AI’s DeepSeek Harness and the Cordis plugin framework. See the [license](LICENSE), [third-party notices](THIRD_PARTY_NOTICES.md) and [upstream trademark guidance](BRAND_GUIDELINES.md).
