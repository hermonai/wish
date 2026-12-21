# Hermon Wish

<img src="apps/web/public/icon-192.png" width="80" height="80" alt="" />

[English](README.md) | 中文

Hermon Wish 支持本地对话和编程任务。选择工作区后即可交付任务，在会话中查看文件和命令操作，再检查代码改动与验证结果。Web 界面和无界面启动器共用源自 DeepSeek Harness 的 Cordis 插件运行时。

界面支持英语、简体中文、日语、西班牙语、法语、德语、俄语和巴西葡萄牙语。

<a id="run"></a><a id="run-from-source"></a>

## 从源码运行

请使用 Node.js 24.x（至少 24.22.3）或 26.13.1 及以上版本，以及 pnpm 11.28.5。运行前请阅读[开发者预览版安全说明](SAFETY.zh.md)。

```sh
git clone --branch master https://github.com/hermonai/wish.git "$HOME/MapleProjects/wish"
cd "$HOME/MapleProjects/wish"
pnpm install --frozen-lockfile
pnpm run build
export WISH_HOME="$HOME/.wish"
pnpm wish web --no-open
```

打开启动器输出的本地地址。在**设置 → 模型**中配置模型服务，选择工作区并发起会话。要在终端执行任务，可运行 `pnpm wish headless "Run the project tests and report any failures"`。模型请求需要先配置服务。[Web 界面指南](docs/user/guide/index.zh.md)

构建后先启动本机可信的 Ollama 服务并确保已安装对话模型。执行 `pnpm wish:assistant` 即可对话，无需选择代码仓库。启动器只监听本机回环地址，采用只读权限，不向模型提供工具。会话保存在 `~/.wish-assistant`，也可用 `WISH_ASSISTANT_HOME` 指定独立目录。Web 服务仍有设置和插件管理功能，请勿对外开放。编程时另行运行 `pnpm wish web`。

## 在 Mac 上安装 Glide

完成构建后，在 macOS 终端运行以下命令。安装器会检查同级的 [Glide](https://github.com/mapleaiorg/glide) 仓库。若没有该仓库，安装器会检出指定版本，按需构建并验证应用，然后安装到 `~/Applications/Glide.app`。已有其他版本时不会覆盖。

```sh
pnpm wish:install
pnpm wish:voice
```

保留 Glide 源码目录供本机使用。离线听写需要 Python 3.12 或 3.13，可在 Glide 的语音设置中安装 Whisper Small。用 `WISH_GLIDE_PYTHON` 指定装有 Glide 的 Python 解释器的绝对路径。

启动本机 Ollama 并安装对话模型后，用 `pnpm wish:voice` 打开语音助手。点击录音按钮开始，停止后文字会写入可编辑的草稿。可以取消录音。只有手动发送后，模型才会收到消息。语音识别不可用时仍可输入文字。安装器不会启动桌面控制，也不会授予系统权限。

## 本地编程和任务预览

使用 `pnpm wish:local` 需要已安装支持视觉和工具调用的 Ollama 模型。该模式提供 Missions，工具仍受各自的权限控制。

```sh
pnpm wish:local
pnpm wish:task --permission-mode read-only "Use mcp__glide__review to preview opening Google Chrome"
```

Wish 通过 Glide 操作桌面。打开 Glide，在它自己的窗口中启用并选择模式，然后在 Wish 对话中提出请求，例如“请 Glide 打开文本编辑”。Glide 初始为 dry-run，只规划步骤，不在屏幕上执行任何操作。在任何模式下，遇到有风险的步骤都会暂停。Wish 可以请求任务、查看状态并停止任务，但不能选择模式、发送点击或按键，也不能读取屏幕。Glide 未打开时不会发送任何内容。安装 Glide 后，此配置不再加载内置的 Computer Use。

`mcp__glide__review` 可在应用未打开时检查命令。可通过 `WISH_GLIDE_REVIEW` 指定可信可执行文件的绝对路径。

模型在最后一次回复后会保持加载 30 分钟，页面打开时 Wish 会先让它读完固定说明。Wish 只在主目录的 `local-prompt.json` 中保存这些说明，不保存你的消息。默认目录为 `~/.wish-local`，可通过 `WISH_LOCAL_HOME` 修改。

## 兼容性与开发

仓库保留了 `dsh` 启动器、工作区包名、配置方案名称和会话格式。请为 Wish 使用独立的数据目录。旧版 Wish 桌面应用使用另一种数据格式。[分支与迁移说明](docs/wish.zh.md)

开发插件请参阅[架构](docs/architecture.zh.md)、[开发指南](docs/development.zh.md)和[贡献指南](CONTRIBUTING.zh.md)。

## 致谢

Wish 基于 DeepSeek AI 的 DeepSeek Harness 和 Cordis 插件框架。参见[许可证](LICENSE)、[第三方声明](THIRD_PARTY_NOTICES.md)和[上游商标指南](BRAND_GUIDELINES.zh.md)。
