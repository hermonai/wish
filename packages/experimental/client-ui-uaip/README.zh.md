---
description: "智能体页面：行业智能体、与其他界面共享的受治理任务、批准，以及经 UAIP 核验的回执，附带其 Host Remote。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-uaip

[English](README.md) | 中文

## 概述

智能体页面把 Wish 连接到一套 MapleAI 部署。用户选择一个行业智能体，发起任务并跟踪它：需要谁批准、智能体可以读取什么、发生了什么，以及结果和经过核验的回执。无论任务由哪个界面发起，连接到同一部署的每个界面都能看到它。MapleAI 拥有任务并决定每个请求；页面不保存任何内容。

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

MapleAI 网关的运营者为每个界面提供一个 `uaip/profile-1` 文件。请确保该文件仅所有者可读，并把 `profile` 设为它的绝对路径。把 `surface` 设为部署应为此页面记录的名称：`wish` 或 `wish-pro`。`refreshMs` 是两次读取任务列表之间的间隔。

在侧边栏打开“智能体”，选择一个智能体，说明你的需要，然后选择“发起任务”。如果此配置文件有批准权限，等待批准的任务会显示其确切范围，以及“批准此范围”和“拒绝”。否则页面会说明由他人决定。有些智能体核对产品发来的数据，例如农场的用水读数。这种核对要在产品里发起，页面会显示数据、待确认的结果，以及由谁说明数据是否真实。关闭页面不会停止任务；“停止任务”才会。答复丢失时，页面会说明结果未知，而不会自动重试。

对于本地配置，`pnpm wish:local` 使用 `WISH_UAIP_PROFILE` 指定的文件；未指定时，如果 `~/.maple/nexus/seats/wish.json` 存在，则使用它。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节 — 点击展开</summary>

Host 入口 `uaipPanel` 通过回环 HTTP 和 Server-Sent Events 使用 UAIP 1。访问密钥始终留在 Host 上。它用配置文件中的公钥核验每个回执、批准和留言的 Ed25519 签名，核验范围文本与其摘要一致，并拒绝它不认识的策略。如果任务带有产品自己的数据，它会核验确切文本就是范围所涵盖的文本，并核验签名结果与声称的结果相同；数据未通过核验时，页面不提供决定。它还拒绝发起人与审批人为同一人的回执。任何一项核验失败的回执都会以 `untrusted` 到达页面，不含其内容。

`follow` 流式提供智能体和任务，`watch` 流式提供单个任务，并从最后一个事件之后继续。每个操作返回一个结果，页面把它转成本地化的提示；`uaip/failed` 失败带有 UAIP 错误码。没有任何 Remote 访问策略列出这个命名空间，所以非所有者 Peer 的每次调用都会被拒绝。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

[任务页面](../client-ui-mission/README.zh.md)

-----

<a id="model-experience"></a>
## 模型体验

无直接影响，因为页面不会向会话添加任何工具、提示或上下文；行业智能体在 MapleAI 部署上使用其自己的模型运行。

#### KV Cache 影响

没有影响。本包不构造模型请求，也不修改提示词。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 智能体审查一个固定的合成案例，或者用产品发来的数据重新计算一个结果，不做任何更改。用户的文字会被签名并展示给审批人，模型不会读取。
- 数据的标题以及是否虚构都是发起人的说法。页面会这样标明，但无法核验。
- 只接受同一台计算机上的网关。智能体说明、步骤、结论和原因按部署所写的原文显示。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者细节 — 点击展开</summary>

`tests/fixtures/uaip-1.vectors.json` 是随 UAIP 1 合约发布的测试向量的副本：一个有效回执和八个必须拒绝的回执。`tests/fixtures/mission-input-1.vectors.json` 是带数据任务的测试向量的副本；其中两个关于记录的案例是产品要遵守的规则，这里不使用。

</details>
