---
description: "Wish Code 侧边栏与会话首页标识。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

[English](README.md) | 中文

## 概述

Web 与桌面应用在侧边栏和空白会话输入框上方显示 Wish Code 的像素 W 标识。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

Web 与桌面配置均加载本插件。本地构建保留侧边栏版本标签，正式构建在标识旁显示产品名称。

<a id="understand-the-implementation"></a>
## 理解实现

浏览器插件通过插槽注册表填充 `sidebar.brand.mark` 与 `conversation.hero.brand.mark`。当 `DSH_CLIENT_BUILD_PROFILE=official` 时，它还填充 `sidebar.brand.name`。注册随插槽声明加载、卸载和热更新。

<a id="further-exploration"></a>
## 进一步探索

有关组合与插槽生命周期，请参阅 [Web 客户端架构](../../../docs/subsystems/web-client.zh.md)。

<a id="model-experience"></a>
## 模型体验

无，因为本包只贡献浏览器呈现；这里没有任何内容进入模型请求。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 浏览器标签页标题由 `DSH_CLIENT_TITLE` 和外壳语言设置决定。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
