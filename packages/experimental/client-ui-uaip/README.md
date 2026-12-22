---
description: "The Agents page: industry agents, governed missions shared with other surfaces, approvals, and checked receipts over UAIP, with its Host Remote."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-uaip

English | [中文](README.zh.md)

## Summary

The Agents page connects Wish to a MapleAI installation. A person picks an industry agent, asks for a mission, and follows it: who has to approve it, what the agent may read, what happened, and the result with its checked receipt. The same mission is visible in every surface connected to that installation, whichever one started it. MapleAI owns the missions and decides every request; the page keeps nothing.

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

The operator of a MapleAI gateway gives each surface one `uaip/profile-1` file. Keep it readable by its owner only, and set `profile` to its absolute path. Set `surface` to the name the installation should record for this page: `wish` or `wish-pro`. `refreshMs` is the pause between reads of the mission list.

Open Agents in the sidebar, choose an agent, describe what you need, and select Request a mission. If this profile may approve, a mission that waits for approval shows its exact scope with Approve this scope and Reject. Otherwise the page says that another person decides. Some agents check data that a product sends, such as a farm's water readings. A person starts that check in the product, and the page shows the data, the result to confirm, and who says whether the data is real. Closing the page does not stop a mission; Stop mission does. When an answer is lost, the page says that the outcome is unknown instead of trying again.

For the local profile, `pnpm wish:local` uses the file named by `WISH_UAIP_PROFILE`, or `~/.maple/nexus/seats/wish.json` when it exists.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Maintainer details — click to expand</summary>

The Host entry `uaipPanel` speaks UAIP 1 over loopback HTTP and Server-Sent Events. Access keys stay on the Host. It checks the Ed25519 signature of every receipt, approval, and note against the key in the profile, checks that the scope text matches its digest, and refuses a policy it does not know. For a mission that carries a product's own data, it checks that the exact text is the one the scope covers and that the signed result equals the claimed one; when the data fails a check, the page shows no decision. It refuses a receipt whose requester and reviewer are the same person. A receipt that fails any check reaches the page as `untrusted`, without its content.

`follow` streams the agents and missions, and `watch` streams one mission and resumes after its last event. Each action returns a result that the page turns into a localized message; a `uaip/failed` failure carries the UAIP error code. No Remote access policy names the namespace, so a non-owner Peer is refused every call.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

[Missions page](../client-ui-mission/README.md)

-----

<a id="model-experience"></a>
## Model Experience

None, as the page adds no tool, prompt, or context to a Session; industry agents run on the MapleAI installation with its own model.

#### KV Cache effect

No effect. This package builds no model request and changes no prompt.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- An agent reviews one fixed synthetic case, or recalculates a result from data that a product sent. It changes nothing. A person's words are signed and shown to the reviewer, and the model does not read them.
- The title of the data and whether it is made up are the requester's words. The page labels them so and cannot check them.
- Only a gateway on the same computer is accepted. Agent instructions, steps, findings, and reasons appear as the installation wrote them.

-----

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Maintainer details — click to expand</summary>

`tests/fixtures/uaip-1.vectors.json` is a copy of the vectors published with the UAIP 1 contract: one valid receipt and eight that must be refused. `tests/fixtures/mission-input-1.vectors.json` is a copy of the vectors for missions that carry data; its two cases about the subject are rules for the product and are not used here.

</details>
