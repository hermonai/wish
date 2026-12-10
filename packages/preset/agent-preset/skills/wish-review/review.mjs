// Adapted from hermonai/wishcode electron/native/tools/diff-review.ts.
import { spawnSync } from 'node:child_process'

const examplesLimit = 30
const rules = [
  ['possibleCredential', /(?:api[_-]?key|secret|token|password|passwd|credential|auth)\s*[:=]\s*['"][^'"]{8,}|\b(?:AKIA[A-Z0-9]{16}|ghp_[a-zA-Z0-9]{36}|sk-[a-zA-Z0-9]{32,})/i],
  ['debugCode', /\b(?:console\.(?:log|debug)|debugger|fmt\.Println)\b|\bdbg!|\bprint\s*\(/],
  ['incompleteMarker', /\b(?:TODO|FIXME|HACK|XXX|placeholder|CHANGEME)\b/i],
]

function git(step, args) {
  const result = spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 10_000,
    // The shell redacts credential-bearing GIT_CONFIG_KEY_* entries. Reset their count together.
    env: { ...process.env, GIT_CONFIG_COUNT: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
  })
  if (result.error || result.status !== 0) {
    throw new Error(step + ': ' + (result.error?.code ?? result.signal ?? 'git exit ' + result.status))
  }
  return result.stdout
}

function review(step, options) {
  const patch = git(step, ['diff', ...options, '--relative', '--no-prefix', '--no-color',
    '--output-indicator-new=+', '--output-indicator-old=-', '--output-indicator-context= ',
    '--submodule=short', '--no-ext-diff', '--no-textconv', '--no-renames', '--unified=0', '--', '.'])
  const findings = []
  let files = 0
  let added = 0
  let deleted = 0
  let findingCount = 0
  let path = ''
  let lineNumber
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) {
      files++
      lineNumber = undefined
      path = ''
    } else if (line.startsWith('@@ ')) {
      const start = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
      lineNumber = start ? Number(start[1]) : undefined
    } else if (lineNumber === undefined) {
      if (line.startsWith('+++ ')) path = line.slice(4).replace(/\t$/, '')
    } else if (line.startsWith('+')) {
      added++
      for (const [kind, pattern] of rules) {
        if (!pattern.test(line.slice(1))) continue
        findingCount++
        if (findings.length < examplesLimit) findings.push({ path, line: lineNumber, kind })
      }
      lineNumber++
    } else if (line.startsWith('-')) {
      deleted++
    } else if (line.startsWith(' ')) {
      lineNumber++
    }
  }
  // A combined merge diff has a different line-number grammar.
  if (/^diff --(?:cc|combined) /m.test(patch) || /^\* Unmerged path /m.test(patch)) throw new Error(step + ': unresolved merge')
  return { files, added, deleted, findingCount, findings }
}

try {
  if (git('index', ['ls-files', '--unmerged', '-z', '--', '.'])) throw new Error('index: unresolved merge')
  const staged = review('staged', ['--cached'])
  const unstaged = review('unstaged', [])
  const untracked = git('untracked', ['ls-files', '-z', '--others', '--exclude-standard', '--', '.']).split('\0').filter(Boolean)
  process.stdout.write(JSON.stringify({ staged, unstaged, untracked: { count: untracked.length, paths: untracked.slice(0, examplesLimit) } }) + '\n')
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error.message }) + '\n')
  process.exitCode = 1
}
