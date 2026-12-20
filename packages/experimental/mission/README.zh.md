---
description: "持久的工程任务：并行工作树候选方案、独立验证、评审转交和待办收件箱。"
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

[English](README.md) | 中文

## 概述

`ctx.missions` 把工程任务保存为持久记录。任务写明目标、仓库、所有候选方案共同的起始提交、可执行的验收检查，以及针对上报指标的约束。每个候选方案在自己的 Git 工作树和分支上工作。Host 亲自验证候选方案，不用加权分数进行比较，把逐行评审转交给候选方案的智能体，并在需要人来决定时生成待办事项。它不合并、不推送、不发布任何内容。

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

[任务 Bundle](../mission-bundle/README.zh.md) 会同时加载这个服务和[任务页面](../client-ui-mission/README.zh.md)。`create()` 把基准引用解析为提交；有验收标准时任务存为 `ready`，否则为 `draft`。带 `argv` 的标准是检查，它在每个候选方案的检出中直接运行，不经过 shell；不带 `argv` 的标准需要人来确认。检查通过打印 `WISH_METRIC <name>=<number>` 行上报指标。约束把一个指标与界限比较；设置了 `relativeToBaseline` 时，与基线的测量值乘以界限比较。

`createCandidate()` 在 `<repository>/.wish/worktrees/<mission>/<candidate>` 新建工作树，分支为 `wish/mission/<mission>/<candidate>`，并在工作树目录写入内容为 `*` 的 `.gitignore`，使仓库状态保持干净。候选方案的执行方式可以是 Wish 会话（`session`，可选智能体预设）、脚本智能体（`scripted`）或未改动的基准（`baseline`）。脚本智能体是检出中 `.wish/agents/<name>.json` 的数据文件，schema 为 `wish.scripted-agent/v1`，其步骤可以说明、提问、按精确替换编辑文件或写入文件；它不使用模型，而且每条记录都写明执行方式，脚本的结果不会被当成模型的结果展示。

`verify()` 在每个候选方案的检出中运行全部检查，先运行基线，一次一个候选方案。每次运行记录基准提交、被验证检出的 tree id、平台、架构、Node 和 Git 版本、主机名摘要，并为每项检查记录状态、退出码、信号、耗时、输出摘要、输出末尾和指标。超时的检查为 `inconclusive`；无法启动的检查为 `blocked`。证据对应的 tree id 与当前不同时，候选方案为 `incomplete`。必需检查失败或硬约束被违反时为 `ineligible`；必需检查或硬约束指标无法确定时为 `inconclusive`；没有当前证据或确认时为 `incomplete`；否则为 `eligible`。

`annotate()` 用精确的行文本把评论锚定到候选方案已记录修订的若干行上。候选方案改动后，只有这些行恰好出现一次时评论才会跟着移动；否则评论变为 `outdated`，绝不会挂到别的代码上。`submitReview()` 把一个候选方案的全部草稿作为一次修订请求发出：发给它的会话作为提示，或运行脚本的下一轮修订。只有人可以选定候选方案和完成任务，并且只能选定合格的候选方案，除非记录了书面例外。`cleanup()` 先把已记录的改动提交到候选分支，再不加强制地移除检出；遇到任务没有记录的改动会拒绝，除非 `preserveUnrecorded` 让它把这些改动也提交。`prepareIntegration()` 提交选定的候选方案，并返回由人来执行的合并命令。

待办事项按键去重并统计出现次数。候选会话的审批和提问请求只被观察、不被回答：对应事项指向该会话，由现有的权限策略和回答者决定。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>维护者细节 — 点击展开</summary>

记录保存在 `wish_missions` 存储域中，任务、候选方案、运行、评论、评审批次和待办事项各占一条记录。同一任务的状态变更在一条 promise 链中执行，并追加一条带操作者、原因和修订号的历史。活动状态按以下顺序从实时事实推导：有验证在运行、有未处理的审批、有未处理的提问、没有运行中的智能体且已有验证过的候选方案、其余情况为运行中。Host 重启后，运行中的验证变为 `interrupted`，工作中的候选方案变为空闲，未处理的审批和提问被关闭，缺失的检出会生成 `environment-unavailable` 事项。

修订是检出全部内容的 tree id，通过临时索引写出，检出自己的索引不受影响。Git 通过 `ctx.subprocess` 使用仓库自己的配置运行；`cleanup()` 和 `prepareIntegration()` 创建的提交跳过 hook 和签名。

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

[任务页面](../client-ui-mission/README.zh.md) · [任务 Bundle](../mission-bundle/README.zh.md)

-----

<a id="model-experience"></a>
## 模型体验

### 候选方案的会话提示

#### 模型可见内容

候选会话的启动提示包含 `Objective: <objective>`。会话候选方案开始时收到一条提示：任务标题和目标、候选方案的做法、它的检出和分支、验收检查及其命令，以及约束。提交的评审之后作为另一条提示到达，逐条列出评论的文件、行范围、精确行文本和内容。两者都是候选会话日志中普通的用户消息。

#### Token 影响

会话候选方案的初始提示和评审意见占用输入 Token。脚本候选方案只回放数据文件。

#### KV Cache 影响

除这两条提示外没有影响；它们像普通用户消息一样追加到候选会话中。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 必需的人工标准目前还无法确认，所以含有这类标准的任务只能通过书面例外来选定。待办事项的标题和详情是 Host 写的英文。验证在 Host 自己的机器上一次运行一个候选方案；除子进程运行时外，检查没有额外沙箱。会话候选方案的活动来自当前 Host 的会话事件，所以重启前启动的候选方案会把重启显示为最近事件。

-----

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者细节 — 点击展开</summary>

`tests/domain.spec.ts` 固定生命周期、合格性、比较、指标和锚定规则。`tests/demonstrator.spec.ts` 在 `fixtures/reference-app` 上用真实的 Git 工作树和真实检查运行参考任务：三个脚本候选方案、一次澄清、两次检查失败、一轮评审修订、一次 Host 重启、选定，以及保留手工编辑的清理。

</details>
