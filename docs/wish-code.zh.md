# Wish Code 分支与迁移说明

[English](wish-code.md) | 中文

本分支基于 DeepSeek Harness 发布合并 PR #9900（0.2.3-alpha.4）。用于比对的旧版 Wish Code 位于 `hermonai/wishcode` 的 `b510432`。开始时两个工作区均无未提交改动。上游启动器帮助显示 `dsh` 和 DeepSeek Harness。旧版 Electron 应用自带工具循环、模型适配器和存储格式。本分支使用 Cordis 插件、配置补丁、已有的权限系统和事件驱动的会话记录。

## 产品标识与兼容性

| 位置 | Wish Code 行为 | 验证方式 |
|---|---|---|
| 源码与打包的 CLI | `wish-code` 使用现有配置方案，默认数据目录为 `~/.wish-code`；兼容入口 `dsh` 仍使用 `~/.dsh`。显式设置非空 `DSH_HOME` 可覆盖两者。 | 使用独立目录比较启动结果，运行 `pnpm wish-code --help`。 |
| Web、PWA、桌面与安装器 | 网页标题、安装清单、侧栏标志、桌面欢迎界面和安装器均使用 Wish Code。桌面保留语言选择器及系统语言识别。 | 运行 `pnpm run verify:wish-brand` 和 `pnpm run check:i18n`。 |
| 模型与工具 | 系统提示标明 Wish Code 来自 hermon.ai。服务商路由、模型标识、凭证及外部协议保留原名。 | 查看会话记录中的系统提示。 |
| 集成 | 保留工作区包名、导入、插件标识、配置方案、SDK 和会话格式。包作用域沿用上游名称。本地依赖版本由锁文件确定。 | 按根目录 README 安装锁定依赖并构建。 |
| 发布 | 本地桌面包使用 Wish Code 名称和独立应用标识。生产更新源需显式设置。默认关闭主机遥测和会话上传。上游包的发布任务受到仓库归属限制。 | 用本地夹具运行打包和遥测测试。 |
| 声明 | 保留上游版权、MIT 许可证、第三方声明和历史引用。复用的 Wish 美术资源来自 hermon.ai 旧仓库，其清单标注为专有。 | 分发前核对下表的素材来源。 |

复用兼容的 Harness 数据目录时，请先关闭两套应用，将目录私下复制到空的新位置，再把 `DSH_HOME` 指向副本。目录中可能包含凭证和可执行插件配置。启动器不会自动导入或合并数据。旧版 Wish Code Electron 配置格式不同，此处没有导入器。启用新的包作用域、签名安装器和公开更新渠道属于发布阶段工作。

## 旧版资源复用

下表所有源路径均对应旧仓库的 `b510432`。

| 来源 | 决策与目标位置 | 验证依据 |
|---|---|---|
| `src/shell/branding/WMark.tsx`、`assets/logo.svg` | 将像素 W 适配为使用主题前景色的 `packages/client/ui-brand-official/src/client/Brand.tsx`，应用图标使用其矢量形状。 | 默认 Web 组合包含品牌插件；桌面与 Web 图标使用同一矢量源生成。 |
| `assets/wish-wordmark.svg` | 欢迎界面与文档采用旧版字标。 | 见 `apps/desktop/renderer/assets/welcome-brand.svg` 和 `website/public/wordmark.svg`。 |
| `assets/icon.png`、`assets/wish-wordmark.png`、`build/icon.{png,svg,icns}` | 新导出以矢量原稿为准，省略备用图标与重复位图。 | `apps/web/scripts/render-app-icons.ts` 从 `apps/desktop/resources/icon.svg` 生成 PWA 图标。 |
| `assets/hermon-logo.{png,svg}` | 文档导航中的母品牌链接采用原版矢量标志，启动器和侧栏保留产品图标。 | 见 `website/public/hermon-logo.svg` 和导航配置。 |
| `electron/native/tools/diff-review.ts`、`electron/native/skills/builtin/code-review.md` | 将审查逻辑适配为内置的 `wish-review` 技能。分别报告已暂存、未暂存、未跟踪路径和行数，限制提示数量并省略匹配行的内容。 | 见 `packages/preset/agent-preset/skills/wish-review/` 及其测试。 |
| `electron/native/project/detect.ts`、Electron 工具循环、模型适配器与界面覆盖层 | 暂缓额外的项目识别与主题，沿用 Cordis 服务、沙箱、客户端和会话日志。 | 无界面测试通过实际工具循环修复项目并验证。 |

## 复现验证

安装依赖后在仓库根目录运行以下命令。编程流程测试创建临时 Git 仓库，检查故意写错的加法函数，修复后再次运行检查并读取差异。脚本模拟模型的工具选择；启动器、文件改动、命令和审查程序均实际执行。

```sh
pnpm run verify:wish-brand
pnpm run check:i18n
pnpm exec vitest run packages/preset/agent-preset/tests/wish-review.spec.ts
pnpm exec vitest run --config vitest.e2e.config.ts apps/cli/tests/profiles/headless/tests/wish-review.e2e.ts
pnpm run test:snapshot -t 'apply-patch-update|apply-patch-partial'
```

Git 出错时审查程序以失败状态退出。没有提示仅代表配置的检查没有发现问题。未跟踪文件的内容、业务需求和项目测试需要单独核实。测试夹具验证了原测试文件不变，最终未暂存差异只有一个文件，新增及删除各一行。

## 维护与评估

在独立分支中对比或合并上述 Harness 基线之后的上游改动。集成后重新构建、检查语言、执行无界面测试和录制会话回放。解决冲突时保留持久化标识与发布署名。

比较模型时，使用同一初始仓库的独立副本，提交相同的缺陷修复、功能与约束重构任务，统一权限、可用模型版本、最大轮次与预算。用同一组外部验收检查每棵结果树，保存差异，并记录重试、人工介入、耗时和服务商报告的用量。本地夹具评估运行时行为；真实模型成本、竞品表现和跨平台安装器需要单独验证。
