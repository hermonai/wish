---
kind: upgrade-guide
description: "Wish 使用 WISH_HOME 和 ~/.wish 替代原来的主目录配置。"
---
# Wish 主目录和启动命令

[English](guide.md) | 中文

## 变更

产品名称和命令分别为 `Wish` 和 `wish`。`WISH_HOME` 可覆盖默认的 `~/.wish` 目录，用于设置、凭据、配置和会话。受管理的环境变量前缀从 `DSH_` 改为 `WISH_`，程序不再读取旧名称，也不会自动移动现有数据。

## 迁移

1. 停止所有运行中的应用实例。
2. 备份原来的 `~/.wish-code` 或 `~/.dsh` 目录。将内容复制到空的 `~/.wish`，或将 `WISH_HOME` 设置为现有目录。不要合并两个已有数据的主目录。
3. 将 shell 配置、服务和自动化中的 `DSH_` 前缀改为 `WISH_`。运行 `pnpm wish --help` 验证启动命令。
4. 启动 Wish，确认配置、设置和会话正确后再删除备份。旧版 wishcode Electron 数据格式不同，不能直接复制到此目录。
