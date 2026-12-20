---
description: "Durable engineering missions: parallel worktree candidates, independent verification, review routing, and an attention Inbox."
kind: "package-reference"
---

# @deepseek-ai/dsh-mission

English | [中文](README.zh.md)

## Summary

`ctx.missions` keeps engineering missions as durable records. A mission states an objective, a repository, the commit every candidate starts from, executable acceptance checks, and constraints on reported metrics. Each candidate works in its own Git worktree on its own branch. The Host verifies candidates itself, compares them without a weighted score, routes line review to the candidate's agent, and raises attention items when a person must decide. Nothing is merged, pushed, or published.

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

The [Missions bundle](../mission-bundle/README.md) loads this service with the [Missions page](../client-ui-mission/README.md). `create()` resolves the base reference to a commit and stores the mission as `ready` when it has acceptance criteria, otherwise `draft`. A criterion with `argv` is a check that runs in each candidate checkout without a shell; a criterion without one needs a human attestation. A check reports metrics by printing `WISH_METRIC <name>=<number>` lines. A constraint compares one metric with a bound, or with the baseline's measurement times the bound when `relativeToBaseline` is set.

`createCandidate()` adds a worktree at `<repository>/.wish/worktrees/<mission>/<candidate>` on branch `wish/mission/<mission>/<candidate>` and writes a `.gitignore` of `*` in the pool directory, so the repository's status stays clean. A candidate's executor is a Wish Session (`session`, with an optional agent preset), a scripted agent (`scripted`), or the unchanged base (`baseline`). A scripted agent is a data file at `.wish/agents/<name>.json` in the checkout, schema `wish.scripted-agent/v1`, whose steps say, ask a question, edit a file by exact replacement, or write a file; it uses no model, and every record names its executor so that a scripted result is never shown as a model result.

`verify()` runs every check in each candidate's checkout, the baseline first, one candidate at a time. Each run records the base commit, the tree id of the checkout it verified, the platform, architecture, Node and Git versions, a digest of the host name, and per check the status, exit code, signal, duration, output digest, output tail, and metrics. A check that exceeds its timeout is `inconclusive`; a check that cannot start is `blocked`. Evidence for another tree id makes a candidate `incomplete`. A candidate is `ineligible` when a required check fails or a hard constraint is violated, `inconclusive` when a required check or a hard metric is undetermined, `incomplete` without current evidence or attestation, and otherwise `eligible`.

`annotate()` anchors a comment to lines of the candidate's recorded revision with their exact text. After the candidate changes, a comment moves only when those exact lines occur exactly once; otherwise it becomes `outdated` and is never attached to other code. `submitReview()` sends every draft of a candidate as one revision request: a prompt to its Session or the next revision of its script. Only a human selects a candidate and completes a mission, and only for an eligible candidate unless a written exception is recorded. `cleanup()` commits recorded changes to the candidate branch and removes the checkout without force; it refuses changes the mission did not record unless `preserveUnrecorded` commits them too. `prepareIntegration()` commits the selected candidate and returns the merge command for a person to run.

Attention items are deduplicated by key and count their occurrences. Approval and question requests of a candidate Session are observed, never answered: their items route to the Session, where the existing permission policy and answerers decide.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

Records live in the `wish_missions` storage domain, one record per mission, candidate, run, annotation, review batch, and attention item. Status changes of one mission run in one promise chain and append a history entry with the actor, reason, and revision. Active statuses are derived from live facts in this order: a running verification, an open approval, an open question, no running agent with verified candidates, and otherwise running. After a Host restart, running verification runs become `interrupted`, working candidates become idle, open approvals and questions close, and a missing checkout raises an `environment-unavailable` item.

A revision is the tree id of the checkout's whole content, written through a temporary index so the checkout's own index is untouched. Git runs with the repository's configuration through `ctx.subprocess`; commits made by `cleanup()` and `prepareIntegration()` skip hooks and signing.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

[Missions page](../client-ui-mission/README.md) · [Missions bundle](../mission-bundle/README.md)

-----

<a id="model-experience"></a>
## Model Experience

### Candidate Session prompts

#### What the model sees

The candidate Session starts with a prompt containing `Objective: <objective>`. A Session candidate receives one prompt when it starts: the mission title and objective, the candidate's approach, its checkout and branch, the acceptance checks with their commands, and the constraints. A submitted review arrives as one later prompt that lists each comment with its file, line range, exact lines, and text. Both are ordinary user messages in the candidate's Session log.

#### Token effect

Initial prompts and submitted review comments consume input tokens in Session candidates. Scripted candidates replay data files without a model call.

#### KV Cache effect

None beyond the two prompts, which are appended to the candidate Session like any user message.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- A required manual criterion cannot be attested yet, so a mission with one selects only through a written exception. Attention titles and details are English text written by the Host. Verification runs one candidate at a time on the Host's own machine; checks are not sandboxed beyond the subprocess runtime. A Session candidate's activity comes from Session events of the running Host, so a candidate started before a restart shows the restart as its last event.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

`tests/domain.spec.ts` pins the lifecycle, eligibility, comparison, metric, and anchoring rules. `tests/demonstrator.spec.ts` runs the reference mission over `fixtures/reference-app` with real Git worktrees and real checks: three scripted candidates, a clarification, two failed checks, a review revision, a Host restart, selection, and cleanup that keeps a hand edit.

</details>
