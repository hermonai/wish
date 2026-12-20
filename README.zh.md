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

## 使用本地 Ollama 和 Glider

构建完成后，在本机启动 Ollama，并安装支持工具调用的视觉模型。请使用支持 `mcp --offline` 的可信 Glider 版本。启动器会在同级 Glider 仓库中查找 Mac 应用，也可通过 `WISH_GLIDER` 指定可执行文件的绝对路径。

```sh
pnpm wish:local
pnpm wish:task --permission-mode read-only "Use mcp__glider__rehearse to preview Open Chrome"
```

Web 配置启用 **Missions**，可在独立工作树中比较候选方案、运行检查、审阅改动和查看收件箱。两个命令均使用 `~/.wish-local` 或 `WISH_LOCAL_HOME`。Glider 可以检查步骤、预演目标、分析提供的文本和预览三维草稿。离线桥接无法查看桌面或发送输入。Wish 的其他工具仍沿用各自的权限。[模型选择](docs/user/guide/providers.zh.md)

## 兼容性与开发

仓库保留了 `dsh` 启动器、工作区包名、配置方案名称和会话格式。请为 Wish 使用独立的数据目录。旧版 Wish 桌面应用使用另一种数据格式。[分支与迁移说明](docs/wish.zh.md)

开发插件请参阅[架构](docs/architecture.zh.md)、[开发指南](docs/development.zh.md)和[贡献指南](CONTRIBUTING.zh.md)。

## 致谢

Wish 基于 DeepSeek AI 的 DeepSeek Harness 和 Cordis 插件框架。参见[许可证](LICENSE)、[第三方声明](THIRD_PARTY_NOTICES.md)和[上游商标指南](BRAND_GUIDELINES.zh.md)。
