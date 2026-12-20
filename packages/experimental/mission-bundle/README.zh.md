---
description: "在插件页面启用任务：并行工作树候选方案、独立验证、对比、评审和待办收件箱。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-mission-bundle

[English](README.md) | 中文

## 概述

把一个工程目标交给多个候选方案，每个都在自己的 Git 工作树中进行；用你自己的检查逐一验证，对比证据，逐行评审，并在一个收件箱中做决定。在 Web 或桌面端的插件页面启用“任务”；内置配置默认不启用。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

打开插件页面，启用“任务”，然后在侧边栏打开“任务”。[页面说明](../client-ui-mission/README.zh.md#use-this-package)介绍了每个视图。候选方案以 Wish 会话运行并遵守配置的权限策略，或以脚本智能体运行，后者重放数据文件、不使用模型。候选方案的检出和分支会一直保留到你清理为止；清理会保留所有分支。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节 — 点击展开</summary>

这个 Bundle 插入两行：[任务服务](../mission/README.zh.md)和[任务页面](../client-ui-mission/README.zh.md)。服务需要基于 base 的配置所提供的存储域和子进程服务；会话候选方案还需要会话控制器。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

[任务服务](../mission/README.zh.md)

-----

<a id="model-experience"></a>
## 模型体验

### 候选方案的会话提示

#### 模型可见内容

候选会话的启动提示包含 `Objective: <objective>`。会话候选方案会收到[任务服务](../mission/README.zh.md#model-experience)所述的提示。

#### Token 影响

会话候选方案的初始提示和评审意见占用输入 Token。脚本候选方案只回放数据文件。

#### KV Cache 影响

除这些提示外没有影响。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 以各个包的限制为准。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者细节 — 点击展开</summary>

Bundle 图标是在 Bundle 尺寸下重绘的现有 goal 图形，发布前需要设计师批准。

</details>
