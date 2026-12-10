---
kind: upgrade-guide
description: "Wish uses WISH_HOME and ~/.wish instead of the previous home settings."
---
# Wish home and launcher

English | [中文](guide.zh.md)

## Change

The product and command are `Wish` and `wish`. `WISH_HOME` overrides the default `~/.wish` directory for settings, credentials, profiles and sessions. The managed `DSH_*` environment namespace is now `WISH_*`; old environment names are no longer read. Existing data is not automatically moved.

## Migration

1. Stop all running application instances.
2. Back up your previous `~/.wish-code` or `~/.dsh` directory. Copy its contents into an empty `~/.wish`, or set `WISH_HOME` to the existing directory. Do not merge two populated homes.
3. Replace the `DSH_` prefix with `WISH_` in shell configuration, services and automation. Use `pnpm wish --help` to verify the launcher.
4. Start Wish and verify the expected profiles, settings and sessions before removing any backup. Legacy wishcode Electron data uses a different format and cannot be copied into this home.
