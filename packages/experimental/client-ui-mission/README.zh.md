---
description: "任务页面：任务列表、待办收件箱、候选方案卡片、对比、逐行评审和时间线，以及它的 Host Remote。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

[English](README.md) | 中文

## 概述

任务页面把所有工程任务集中在一处：列出每个任务的状态及其等待的决定；收件箱汇集所有未处理的待办事项；对单个任务则展示它的候选方案、证据对比、逐行评审、它自己的收件箱和时间线。Host 入口 `missionPanel` 是页面基于 [`ctx.missions`](../mission/README.zh.md) 的 Remote；每次调用都以所有者身份执行。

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

在插件页面启用“任务”；[任务 Bundle](../mission-bundle/README.zh.md) 会加载这个包。在侧边栏打开“任务”，选择“新建任务”：填写标题、目标、Host 上的仓库路径、基准引用、以命令行表示的验收检查，以及约束。命令行会被拆分成词，不经过 shell。在“候选方案”视图中添加基线和候选方案并启动它们，查看每个候选方案的状态、当前工具、最近活动、改动的文件、分支和检出。“全部验证”会在每个检出中运行检查。

“对比”视图显示合格性及其原因、每项检查的结果、每个约束的测量值与界限，以及每份改动的规模。合格的候选方案可以直接选定；其他候选方案需要书面例外。在“评审”视图中，点击行号添加评论，按住 Shift 点击可扩展范围；加入草稿后，作为一次修订请求发给候选方案。收件箱按紧急程度排列事项；方向键或 `j`、`k` 在事项间移动，“下一项决定”聚焦第一项。属于候选会话的事项会注明这一点，并在该会话中决定。“时间线”视图列出验证证据和状态历史。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节 — 点击展开</summary>

`follow` 流式提供任务总览，`watch` 在服务记录每次变化后流式提供单个任务的详情；页面在显示时打开相应的流，并在连接重置后重新打开。每个操作返回一个结果，页面把它转成本地化的提示；`mission/failed` 失败带有服务的错误码。没有任何 Remote 访问策略列出这个命名空间，所以非所有者 Peer 的每次调用都会被拒绝。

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

候选会话的启动提示包含 `Objective: <objective>`。没有直接影响；到达候选会话的操作见[任务服务](../mission/README.zh.md#model-experience)。

#### Token 影响

会话候选方案的初始提示和评审意见占用输入 Token。脚本候选方案只回放数据文件。

#### KV Cache 影响

除任务服务的提示外没有影响。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 页面按 Host 写的原文显示待办事项的标题、详情和选项名称，目前是英文。验证是一次持续到所有检查结束的请求；页面通过任务状态跟踪进度。评审差异是不带语法高亮的统一行差异。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者细节 — 点击展开</summary>

`tests/controller.spec.ts` 在真实的任务服务和 Git 仓库上驱动 Remote 控制器。

</details>
