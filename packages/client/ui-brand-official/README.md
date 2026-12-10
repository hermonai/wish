---
description: "Wish Code sidebar and conversation artwork."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

English | [中文](README.zh.md)

## Summary

Web and Desktop use the Wish Code pixel W in the sidebar and above the composer on an empty conversation.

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

Both shipped profiles load this plugin. Local builds retain the sidebar version label. Official builds show the product name beside the mark.

<a id="understand-the-implementation"></a>
## Understand the implementation

The browser plugin fills `sidebar.brand.mark` and `conversation.hero.brand.mark` through the slot registry. It also fills `sidebar.brand.name` when `DSH_CLIENT_BUILD_PROFILE=official`. Registrations follow the declarations through load, unload and hot reload.

<a id="further-exploration"></a>
## Further Exploration

See [Web client architecture](../../../docs/subsystems/web-client.md) for the composition and slot lifecycle.

<a id="model-experience"></a>
## Model Experience

None, as the package contributes browser presentation only; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The browser tab title is owned by `DSH_CLIENT_TITLE` and the shell locale.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
