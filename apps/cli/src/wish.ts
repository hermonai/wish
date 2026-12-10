#!/usr/bin/env node
/** Wish launcher. Isolate its default profile before loading the shared CLI. */
import { homedir } from 'node:os'
import { join } from 'node:path'

if (!process.env.WISH_HOME?.trim()) process.env.WISH_HOME = join(homedir(), '.wish')
const { runCli } = await import('./installed-bin.ts')
await runCli()
