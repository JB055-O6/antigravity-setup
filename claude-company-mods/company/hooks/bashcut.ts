// Bash cap's pure logic: where a big output is cut, and the words about it. No `$`, no I/O.

// Sizes in chars (UTF-16 units). V11 (measure/VERIFY.md): the engine itself cuts Bash output at
// 30,000 chars, so the cap acts below that. Economy halves the three sizes. Task 18 tunes them here.
export const BASH_CAP = { over: 12_000, head: 5_000, tail: 5_000, keepLines: 40 } as const

export type CapLimits = { over: number; head: number; tail: number; keepLines: number }

const ERROR_LINE = /error|fail|exception|traceback|fatal/i
// A kept error line longer than this is cut to a window around its match.
const LINE_CHARS = 300

export function capLimits(economy: boolean): CapLimits {
  const { over, head, tail, keepLines } = BASH_CAP
  if (!economy) return { over, head, tail, keepLines }
  return { over: Math.floor(over / 2), head: Math.floor(head / 2), tail: Math.floor(tail / 2), keepLines }
}

// Over `over` chars: the first `head` chars, a marker, up to `keepLines` error lines from the cut
// middle, then the last `tail` chars. No cut splits a surrogate pair. Unchanged when the cut
// would not make the text shorter. `path` is where the whole output was saved.
export function cutOutput(
  text: string,
  o: CapLimits & { path?: string },
): { text: string; cut: boolean; originalChars: number; keptChars: number } {
  const whole = { text, cut: false, originalChars: text.length, keptChars: text.length }
  if (text.length <= o.over) return whole
  const h = edge(text, Math.min(o.head, text.length), true)
  const t = edge(text, Math.max(0, text.length - o.tail), false)
  if (h >= t) return whole
  const kept = errorLines(text, h, t, o.keepLines).map((l) => `${l}\n`).join('')
  const out = `${text.slice(0, h)}\n[company: ${kb(t - h)} KB cut. Full output: ${o.path ?? 'not saved'}]\n${kept}${text.slice(t)}`
  return out.length < text.length ? { text: out, cut: true, originalChars: text.length, keptChars: out.length } : whole
}

// Test/log mode: a test runner's output over TEST_OVER chars keeps the last TEST_TAIL lines and up to
// TEST_KEEP earlier lines that look like a failure (the last ones, in order), all within a cap.
export const TEST_OVER = 8192
const TEST_TAIL = 100
const TEST_KEEP = 200
const TEST_LINE = /fail|error|exception|traceback|fatal|assert/i
const RUNNER = new RegExp(
  '^(?:(?:npm|pnpm|yarn)\\s+(?:run\\s+)?test(?::\\S+)?|pytest|python3?(?:\\.\\d+)?\\s+-m\\s+pytest|go\\s+test|cargo\\s+test' +
    '|(?:\\S*/)?(?:phpunit|pest)|(?:\\S*/)?artisan\\s+test|(?:\\S*/)?sail\\s+test|jest|vitest(?:\\s+run)?)(?:\\s|$)',
)
// A segment after the runner that cannot change what the person wants from the output.
// An echo with a command substitution can print anything, so it is not trivial.
const TRIVIAL = /^(?:echo\b(?!.*(?:\$\(|`)).*|true|:|exit(?:\s+\d+)?)$/
const ARG_FLAGS = new Set(['-w', '--workdir', '-u', '--user', '-e', '--env', '--name', '-v', '--volume', '--entrypoint'])
const WRAPPER = /^(?:docker|docker-compose|sail|(?:\S*\/)?sail)$/

// A command that runs a test runner. A chain (`&&`, `||`, `;`) counts only when it holds one runner
// and only trivial segments (`echo $?`, `true`, `exit 1`) follow it.
// shortcut: splits on operators even inside quotes, so a quoted `;` can mis-detect; harmless, since
// only exit-0 output over 8 KB is cut and the full output is saved. Upgrade with a real shell parser.
export function isTestRun(command: string): boolean {
  const segs = command.split(/&&|\|\||;|\n/).map((x) => x.replace(/^[\s(]+|[\s)]+$/g, ''))
  const at = segs.findIndex(runnerOf)
  return at >= 0 && !segs.some((x, i) => i !== at && runnerOf(x)) && segs.slice(at + 1).every((x) => TRIVIAL.test(x))
}

// True when the segment, after `time`, `timeout N`, `env VAR=x`, `npx`, `uv run` and `php [-d x]`,
// starts with a runner. Behind docker or sail, the runner must be the launched command: the word
// after the service of `exec` or `run`, or sail's own first word. A pipe ends the command.
function runnerOf(seg: string): boolean {
  const w = seg.trim().split(/\s+/)
  const pipe = w.indexOf('|')
  if (pipe >= 0) w.length = pipe
  if (!WRAPPER.test(w[0] ?? '')) return direct(w)
  if (/(?:^|\/)sail$/.test(w[0]!)) return direct([...w]) || direct(w.slice(1))
  const v = w.findIndex((x) => x === 'exec' || x === 'run')
  if (v < 0) return false
  let i = v + 1
  while (i < w.length && w[i]!.startsWith('-')) i += ARG_FLAGS.has(w[i]!) ? 2 : 1
  return direct(w.slice(i + 1))
}

function direct(w: string[]): boolean {
  for (;;) {
    const a = w[0] ?? ''
    if (a === 'env' || a === 'npx' || a === 'php' || a === 'time' || /^\w+=/.test(a)) w.shift()
    else if (a === 'timeout') w.splice(0, w[1]?.startsWith('-') ? 3 : 2)
    else if (a === '-d') w.splice(0, 2)
    else if (a === 'uv' && w[1] === 'run') w.splice(0, 2)
    else break
  }
  return RUNNER.test(w.join(' '))
}

// Over TEST_OVER chars: a note, the failure lines from before the tail, then the last 100 lines,
// all within `cap` chars (the tail first, then failure lines newest first). Unchanged when that
// would not make the text shorter.
export function cutTestOutput(
  text: string,
  path: string | undefined,
  cap: number = BASH_CAP.over,
): { text: string; cut: boolean; originalChars: number; keptChars: number } {
  const whole = { text, cut: false, originalChars: text.length, keptChars: text.length }
  if (text.length <= Math.min(TEST_OVER, cap)) return whole
  // A final newline is not a line: the tail holds 100 real lines.
  const end = text.endsWith('\n') ? '\n' : ''
  const lines = (end ? text.slice(0, -1) : text).split('\n')
  const early = lines.slice(0, Math.max(0, lines.length - TEST_TAIL))
  const tail = lines.slice(early.length)
  const room = cap - (path?.length ?? 9) - 70
  // Tail first; if it alone is over the room, the oldest tail lines go.
  let tailChars = tail.reduce((n, l) => n + l.length + 1, 0)
  while (tail.length > 1 && tailChars > room) tailChars -= tail.shift()!.length + 1
  // One huge last line: its end, windowed like a failure line.
  if (tailChars > room) {
    tail[0] = windowOf(tail[0]!, tail[0]!.length)
    tailChars = tail[0].length + 1
  }
  const matches: string[] = []
  for (const l of early) {
    const m = TEST_LINE.exec(l)
    if (m) matches.push(windowOf(l, m.index))
  }
  const kept: string[] = []
  let used = tailChars
  for (const l of matches.slice(-TEST_KEEP).reverse()) {
    if (used + l.length + 1 > room) break
    kept.unshift(l)
    used += l.length + 1
  }
  const note = `[company: ${lines.length - tail.length - kept.length} lines cut. Full output: ${path ?? 'not saved'}]\n`
  const out = note + kept.map((l) => `${l}\n`).join('') + tail.join('\n') + end
  return out.length < text.length ? { text: out, cut: true, originalChars: text.length, keptChars: out.length } : whole
}

// The dashboard card's sentence (Task 16 draws it).
export function capCard(keptChars: number, originalChars: number, path?: string): string {
  const where = path ? `The full output is in ${path}.` : 'The full output is not in a file.'
  return `Output cap: Claude sees ${kb(keptChars)} KB of ${kb(originalChars)} KB. ${where}`
}

// `<scratchpad>/company-out`, or undefined for an absent or relative scratchpad: a relative one
// would land in the project.
export function outDir(scratchpad: unknown): string | undefined {
  if (typeof scratchpad !== 'string' || !/^(\/|[A-Za-z]:[\\/])/.test(scratchpad)) return undefined
  return `${scratchpad.replace(/[\\/]+$/, '')}/company-out`
}

// The command that deletes `dir` (the engine's fs has no delete). cmd reads `/x` as a switch,
// so on Windows every `/` (outDir adds one) becomes `\`.
export function deleteArgv(dir: string, platform: string | undefined): string[] {
  return platform === 'windows' ? ['cmd', '/d', '/c', 'rmdir', '/s', '/q', dir.replace(/\//g, '\\')] : ['rm', '-rf', '--', dir]
}

// The chat notice when the saved outputs stay after session end.
export function dropNotice(dir: string): string {
  return `company · BASH CAP · Company cannot delete the saved Bash output. Delete this folder: ${dir}`
}

// Chars as whole KB (1 KB = 1,000 chars, as the V11 limit is counted).
export function kb(chars: number): number {
  return Math.round(chars / 1000)
}

// `i` moved off the middle of a surrogate pair: back to the pair's start, or past its end.
function edge(s: string, i: number, back: boolean): number {
  const split = i > 0 && i < s.length && isLow(s.charCodeAt(i)) && isHigh(s.charCodeAt(i - 1))
  return split ? (back ? i - 1 : i + 1) : i
}

function isHigh(c: number): boolean {
  return c >= 0xd800 && c <= 0xdbff
}

function isLow(c: number): boolean {
  return c >= 0xdc00 && c <= 0xdfff
}

// Up to `max` lines that reach into the cut middle [h, t) and match ERROR_LINE, in order.
function errorLines(text: string, h: number, t: number, max: number): string[] {
  const out: string[] = []
  // From `h`, not `h - 1`: a line whose `\n` sits at `h` is wholly in the head.
  let at = text.lastIndexOf('\n', h) + 1
  while (at < t && out.length < max) {
    let end = text.indexOf('\n', at)
    if (end === -1) end = text.length
    const line = text.slice(at, end)
    const m = ERROR_LINE.exec(line)
    if (m) out.push(windowOf(line, m.index))
    at = end + 1
  }
  return out
}

// A long line cut to LINE_CHARS around its match, `…` where text was left out.
function windowOf(line: string, at: number): string {
  if (line.length <= LINE_CHARS) return line
  const from = edge(line, Math.max(0, Math.min(at - 100, line.length - LINE_CHARS)), false)
  const to = edge(line, Math.min(line.length, from + LINE_CHARS), true)
  return `${from > 0 ? '…' : ''}${line.slice(from, to)}${to < line.length ? '…' : ''}`
}
