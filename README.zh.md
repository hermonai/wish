# Wish Code

<img src="apps/web/public/icon-192.png" width="80" height="80" alt="" />

[English](README.md) | 中文

Wish Code 是 hermon.ai 的编程智能体。选择工作区后即可交付任务，在会话中查看文件和命令操作，再检查代码改动与验证结果。Web 界面和无界面启动器共用源自 DeepSeek Harness 的 Cordis 插件运行时。

界面支持英语、简体中文、日语、西班牙语、法语、德语、俄语和巴西葡萄牙语。

<a id="run"></a><a id="run-from-source"></a>

## 从源码运行

请使用 Node.js 24.x（至少 24.22.3）或 26.13.1 及以上版本，以及 pnpm 11.28.5。运行前请阅读[开发者预览版安全说明](SAFETY.zh.md)。

```sh
git clone --branch master https://github.com/hermonai/wish-code.git
cd wish-code
pnpm install --frozen-lockfile
pnpm run build
export DSH_HOME="$HOME/.wish-code"
pnpm wish-code web --no-open
```

打开启动器输出的本地地址。在**设置 → 模型**中配置模型服务，选择工作区并发起会话。要在终端执行任务，可运行 `pnpm wish-code headless "Run the project tests and report any failures"`。模型请求需要先配置服务。[Web 界面指南](docs/user/guide/index.zh.md)

## 兼容性与开发

仓库保留了 `dsh` 启动器、工作区包名、配置方案名称和会话格式。请为 Wish Code 使用独立的数据目录。旧版 Wish Code 桌面应用使用另一种数据格式。[分支与迁移说明](docs/wish-code.zh.md)

开发插件请参阅[架构](docs/architecture.zh.md)、[开发指南](docs/development.zh.md)和[贡献指南](CONTRIBUTING.zh.md)。

## 致谢

Wish Code 基于 DeepSeek AI 的 DeepSeek Harness 和 Cordis 插件框架。参见[许可证](LICENSE)、[第三方声明](THIRD_PARTY_NOTICES.md)和[上游商标指南](BRAND_GUIDELINES.zh.md)。
