/** Unified line rows of a base and a candidate text. */
import { diffLines } from 'diff'

/** One row of a unified diff; `line` is the candidate line number, `null` for a removed line. */
export interface DiffRow {
  readonly kind: 'context' | 'added' | 'removed'
  readonly line: number | null
  readonly text: string
}

/**
 * Unified rows of a base and a candidate text.
 * @param base - base text, `null` for an added file.
 * @param head - candidate text, `null` for a deleted file.
 * @returns rows in reading order.
 */
export function diffRows(base: string | null, head: string | null): DiffRow[] {
  const rows: DiffRow[] = []
  let line = 1
  for (const part of diffLines(base ?? '', head ?? '')) {
    const lines = part.value.replace(/\n$/, '').split('\n')
    for (const text of lines) {
      if (part.removed) rows.push({ kind: 'removed', line: null, text })
      else rows.push({ kind: part.added ? 'added' : 'context', line: line++, text })
    }
  }
  return rows
}
