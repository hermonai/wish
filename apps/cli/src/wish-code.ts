#!/usr/bin/env node
/** Wish Code launcher. Isolate its default profile before loading the shared CLI. */
import { homedir } from 'node:os'
import { join } from 'node:path'

if (!process.env.DSH_HOME?.trim()) process.env.DSH_HOME = join(homedir(), '.wish-code')
const { runCli } = await import('./installed-bin.ts')
await runCli()
