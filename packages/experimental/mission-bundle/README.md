---
description: "Enable Missions from the Plugins page: parallel worktree candidates, independent verification, comparison, review, and an attention Inbox."
kind: "package-bundle"
---

# @deepseek-ai/dsh-mission-bundle

English | [中文](README.zh.md)

## Summary

Give one engineering objective to several candidates, each in its own Git worktree, verify every candidate with your own checks, compare the evidence, review lines, and decide from one Inbox. Enable Missions on the Web or Desktop Plugins page; shipped profiles leave it disabled.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Open Plugins, enable Missions, and open Missions in the sidebar. The [page](../client-ui-mission/README.md#use-this-package) describes each view. Candidates run as Wish Sessions under the profile's permission policy, or as scripted agents that replay a data file and use no model. Candidate checkouts and branches stay until you clean them up; cleanup keeps every branch.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

The bundle inserts two rows: the [mission service](../mission/README.md) and the [Missions page](../client-ui-mission/README.md). The service needs the storage domain and subprocess services of base-backed profiles; Session candidates also need the Session controller.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

[Mission service](../mission/README.md)

-----

<a id="model-experience"></a>
## Model Experience

### Candidate Session prompts

#### What the model sees

The candidate Session starts with a prompt containing `Objective: <objective>`. Session candidates receive the prompts the [mission service](../mission/README.md#model-experience) describes.

#### Token effect

Initial prompts and submitted review comments consume input tokens in Session candidates. Scripted candidates replay data files without a model call.

#### KV Cache effect

None beyond those prompts.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The package rows' limitations apply.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

The bundle icon redraws the existing goal glyph at bundle size and needs designer approval before release.

</details>
