/** Split a command line into argv without a shell. */

/**
 * Split a command line into words. Single and double quotes group words and
 * a backslash escapes the next character outside single quotes; nothing is
 * expanded, because the Host runs the words directly without a shell.
 * @param line - the command line.
 * @returns the words, or `undefined` when a quote is not closed.
 */
export function splitCommand(line: string): string[] | undefined {
  const words: string[] = []
  let word = ''
  let started = false
  let quote: '"' | '\'' | null = null
  for (let index = 0; index < line.length; index++) {
    const char = line[index] as string
    if (quote === '\'') {
      if (char === '\'') quote = null
      else word += char
      continue
    }
    if (char === '\\' && index + 1 < line.length) {
      word += line.charAt(++index)
      started = true
      continue
    }
    if (quote === '"') {
      if (char === '"') quote = null
      else word += char
      continue
    }
    if (char === '"' || char === '\'') {
      quote = char
      started = true
      continue
    }
    if (/\s/.test(char)) {
      if (started) words.push(word)
      word = ''
      started = false
      continue
    }
    word += char
    started = true
  }
  if (quote !== null) return undefined
  if (started) words.push(word)
  return words
}

/**
 * Render argv as one command line that {@link splitCommand} reads back.
 * @param argv - the words.
 * @returns the command line.
 */
export function joinCommand(argv: readonly string[]): string {
  return argv.map(word => /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll('\'', '\'\\\'\'')}'`).join(' ')
}
