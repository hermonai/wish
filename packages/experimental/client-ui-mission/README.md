---
description: "The Missions page: mission list, attention Inbox, candidate cards, comparison, line review, and timeline, with its Host Remote."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-mission

English | [中文](README.zh.md)

## Summary

The Missions page puts every engineering mission in one place: a list with each mission's status and the decisions it waits for, an Inbox of every open attention item, and for one mission its candidates, a comparison of their evidence, line review, its own Inbox, and its timeline. The Host entry `missionPanel` is the page's Remote over [`ctx.missions`](../mission/README.md); every call acts as the owner.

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

Enable Missions on the Plugins page; the [Missions bundle](../mission-bundle/README.md) loads this package. Open Missions in the sidebar and choose New mission: give a title, an objective, the repository path on the Host, a base reference, acceptance checks as command lines, and constraints. Command lines are split into words without a shell. On the Candidates view, add a baseline and candidates, start them, and follow each one's status, current tool, last activity, changed files, branch, and checkout. Verify all runs the checks in every checkout.

The Compare view shows eligibility with its reasons, each check's result, each constraint's measured value against its bound, and the size of each change. Select is offered for an eligible candidate; any other candidate needs a written exception. On the Review view, click a line number to comment and Shift-click to extend the range, add drafts, and send them to the candidate as one revision request. The Inbox lists items most urgent first; arrow keys or `j` and `k` move between them, and Next decision focuses the first. Items that belong to a candidate Session say so and are decided there. The Timeline view lists verification evidence and the status history.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

`follow` streams the board and `watch` streams one mission's detail after every change of the service's records; the page opens each stream while it is shown and reopens it after a connection reset. Each action returns a result that the page turns into a localized message; a `mission/failed` failure carries the service's error code. No Remote access policy names the namespace, so a non-owner Peer is refused every call.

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

The candidate Session starts with a prompt containing `Objective: <objective>`. None directly; actions that reach a candidate Session are described in [the mission service](../mission/README.md#model-experience).

#### Token effect

Initial prompts and submitted review comments consume input tokens in Session candidates. Scripted candidates replay data files without a model call.

#### KV Cache effect

No effect beyond the mission service's prompts.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The page shows attention titles, details, and option labels as the Host wrote them, in English. Verification is one request that lasts until every check ends; the page follows its progress through the mission's status. The review diff is a unified line diff without syntax highlighting.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

`tests/controller.spec.ts` drives the Remote controller over a real mission service and Git repository.

</details>
