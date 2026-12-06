import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { dropNotice } from '../bashcut'
import { createShared, estimateTokens, type Ctx } from '../core'
import { MODULE_META } from '.'
import { registerBashcap } from './bashcap'

const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const
const END = { reason: 'prompt_input_exit', sessionId: 's1', resume: { id: 's1' } } as const
const OUT = /^\/sp\/company-out\/[\w-]+\.txt$/

function lines(chars: number, from = 0): string {
  let s = ''
  for (let i = from; s.length < chars; i++) s += `line ${String(i).padStart(6, '0')} ok\n`
  return s.slice(0, chars)
}

// Hooks here stand for the engine beneath the plugin.
function quiet(on: On) {
  mock.store(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
}

// Bash answers `stdout` (with `rec` beside it); the scratchpad is /sp unless `sp` says otherwise.
function engine(on: On, stdout: string, o: { sp?: string | null; writeFails?: boolean; rec?: object; error?: boolean; saved?: string; size?: number; readFails?: boolean } = {}) {
  const writes: Array<{ path: string; text: string }> = []
  const sp = o.sp === undefined ? '/sp' : o.sp
  on('session.info', () => ({ value: { transcriptPath: '', ...(sp === null ? {} : { scratchpadDir: sp }) } }))
  on('fs.write', (_, e) => {
    if (o.writeFails) throw new Error('EACCES: permission denied')
    writes.push({ path: e.path, text: e.text })
    return { value: undefined }
  })
  if (o.error) on('tool.call', { tool: 'Bash' }, () => ({ isError: true, result: stdout, text: stdout }) as never)
  else on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: o.saved === undefined ? stdout : stdout.slice(0, 2000), stderr: '', interrupted: false, ...o.rec }, ...(o.saved === undefined ? {} : { text: `<persisted-output>\n${stdout.slice(0, 2300)}` }) }) as never)
  // An engine-saved output: the file holds `stdout`.
  if (o.saved !== undefined) {
    on('fs.stat', () => ({ value: { size: o.size ?? stdout.length } }) as never)
    on('fs.read', () => {
      if (o.readFails) throw new Error('EACCES')
      return { value: stdout } as never
    })
  }
  return writes
}

// $.state for company over an object the test reads: session.end writes the ledger there.
function state(on: On) {
  const held: Record<string, { value: unknown; version: number }> = {}
  on('state.get', (_, e, next) => (e.plugin === 'company' ? { value: held[e.key] ?? { value: undefined, version: 0 } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.plugin !== 'company') return next(e)
    const was = held[e.key] ?? { value: undefined, version: 0 }
    held[e.key] = { value: e.value, version: was.version + 1 }
    return { value: { isSet: true, version: was.version + 1 } }
  })
  return () => (held.ledger?.value as { value: Record<string, { added: number; saved: number; acted: number }> }).value
}

async function bash($: any, agentId?: string): Promise<{ stdout: string } & Record<string, unknown>> {
  const r = await $.tool.call({ tool: 'Bash', command: 'make test', ...(agentId ? { agentId } : {}) })
  expect(r.deny).toBeUndefined()
  return r.result
}

test('a 20 KB output is cut, and the whole of it is saved under the scratchpad', async ($, on) => {
  quiet(on)
  const ledger = state(on)
  const stdout = lines(9000) + 'Traceback (most recent call last):\n' + lines(11_000, 7000)
  const writes = engine(on, stdout)
  const got = await bash($)
  expect(writes).toHaveLength(1)
  expect(writes[0]!.path).toMatch(OUT)
  expect(writes[0]!.text).toBe(stdout)
  expect(got.stdout).toContain(`\n[company: 10 KB cut. Full output: ${writes[0]!.path}]\nTraceback (most recent call last):\n`)
  expect(got.stdout.startsWith(stdout.slice(0, 5000))).toBe(true)
  expect(got.stdout.endsWith(stdout.slice(-5000))).toBe(true)
  expect(got.interrupted).toBe(false)
  await $.session.end({ ...END })
  expect(ledger().bashcap).toEqual({ added: 0, saved: estimateTokens(stdout.length - got.stdout.length), acted: 1 })
})

test('a subagent output is cut too', async ($, on) => {
  quiet(on)
  engine(on, lines(20_000))
  expect((await bash($, 'a1')).stdout).toContain('\n[company: 10 KB cut. Full output: /sp/company-out/')
})

test('a failed write: the marker says not saved and holds no path', async ($, on) => {
  quiet(on)
  engine(on, lines(20_000), { writeFails: true })
  const got = await bash($)
  expect(got.stdout).toContain('\n[company: 10 KB cut. Full output: not saved]\n')
  expect(got.stdout).not.toContain('/sp')
})

test('no scratchpad: nothing is written, and the output is still cut', async ($, on) => {
  quiet(on)
  const writes = engine(on, lines(20_000), { sp: null })
  expect((await bash($)).stdout).toContain('Full output: not saved]')
  expect(writes).toEqual([])
})

test('a relative scratchpad would land in the project: it counts as none', async ($, on) => {
  quiet(on)
  const writes = engine(on, lines(20_000), { sp: 'scratch' })
  expect((await bash($)).stdout).toContain('Full output: not saved]')
  expect(writes).toEqual([])
})

test('an output under the threshold passes unchanged, and nothing is written', async ($, on) => {
  quiet(on)
  const stdout = lines(12_000)
  const writes = engine(on, stdout)
  expect((await bash($)).stdout).toBe(stdout)
  expect(writes).toEqual([])
})

test('an output the engine saved itself passes unchanged', async ($, on) => {
  quiet(on)
  const writes = engine(on, lines(30_000), { rec: { persistedOutputPath: '/p/tool-results/x.txt', persistedOutputSize: 100_001 } })
  expect((await bash($)).stdout).toBe(lines(30_000))
  expect(writes).toEqual([])
})

test('an errored result passes unchanged', async ($, on) => {
  quiet(on)
  // The engine refuses a string where Bash's record goes, so an errored result is never changed.
  const err = `Error: Exit code 1\n${lines(20_000)}`
  on('fs.write', () => {
    throw new Error('no write expected')
  })
  on('tool.call', { tool: 'Bash' }, () => ({ isError: true, result: err, text: err }) as never)
  const r = await $.tool.call({ tool: 'Bash', command: 'make test' })
  expect(r).toMatchObject({ isError: true, result: err })
})

test('economy halves the threshold', async ($, on) => {
  quiet(on)
  // The plugin's own bashcap is off; this copy runs beneath it with economy on.
  mock.env(on, { COMPANY_OFF: 'bashcap' })
  const ctx: Ctx = { id: 'bashcap', caps: {}, shared: createShared(MODULE_META.map((m) => m.id)) }
  ctx.shared.economy = true
  registerBashcap(on, ctx)
  engine(on, lines(7000))
  await $.session.start({ ...START })
  // The test's own copy may not call $.fs (the host scans the test file), so it saves nothing.
  expect((await bash($)).stdout).toContain('\n[company: 2 KB cut. Full output: ')
  expect(ctx.shared.ledger.bashcap.acted).toBe(1)
})

// fs.exists answers `there()`; each process.run is kept, and `gone` says whether it deletes.
function cleanup(on: On, o: { gone: boolean; fails?: boolean }) {
  const runs: Array<readonly string[]> = []
  const notices: string[] = []
  let there = true
  on('fs.exists', (_, e) => ({ value: e.path.endsWith('company-out') && there }))
  on('process.run', (_, e) => {
    runs.push(e.argv)
    if (o.fails) throw new Error('spawn rm ENOENT')
    if (o.gone) there = false
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.append', (_, e, next) => (notices.push(String((e.message.content as any)[0]?.text ?? '')), next(e)))
  return { runs, notices }
}

test('session end deletes the saved outputs', async ($, on) => {
  quiet(on)
  engine(on, lines(20_000))
  const { runs, notices } = cleanup(on, { gone: true })
  await bash($)
  expect(await $.session.end({ ...END })).toEqual({ sessionId: 's1' })
  expect(runs).toEqual([['rm', '-rf', '--', '/sp/company-out']])
  // Gone: the next session end runs nothing.
  await $.session.end({ ...END })
  expect(runs).toHaveLength(1)
  // The cut's own chat line is there (no pane in a test); no delete notice.
  expect(notices).not.toContain(dropNotice('/sp/company-out'))
})

test('on Windows, session end deletes with cmd rmdir and backslashes', async ($, on) => {
  quiet(on)
  on('session.info', () => ({ value: { transcriptPath: '', scratchpadDir: 'C:\\Users\\a\\scratchpad', platform: 'windows' } }))
  const { runs, notices } = cleanup(on, { gone: true })
  await $.session.end({ ...END })
  expect(runs).toEqual([['cmd', '/d', '/c', 'rmdir', '/s', '/q', 'C:\\Users\\a\\scratchpad\\company-out']])
  expect(notices).toEqual([])
})

test('a failed delete never disturbs session end, and one notice names the folder', async ($, on) => {
  quiet(on)
  on('session.info', () => ({ value: { transcriptPath: '', scratchpadDir: '/sp' } }))
  const { runs, notices } = cleanup(on, { gone: false, fails: true })
  expect(await $.session.end({ ...END })).toEqual({ sessionId: 's1' })
  expect(runs).toHaveLength(1)
  expect(notices).toEqual([dropNotice('/sp/company-out')])
})

test('a delete that ends 0 but leaves the folder still gets the notice', async ($, on) => {
  quiet(on)
  on('session.info', () => ({ value: { transcriptPath: '', scratchpadDir: '/sp' } }))
  const { notices } = cleanup(on, { gone: false })
  await $.session.end({ ...END })
  expect(notices).toEqual([dropNotice('/sp/company-out')])
})

test('a cut that would not shorten the output writes no file', async ($, on) => {
  quiet(on)
  const stdout = ('error ' + 'x'.repeat(284) + '\n').repeat(42)
  const writes = engine(on, stdout)
  expect((await bash($)).stdout).toBe(stdout)
  expect(writes).toEqual([])
})

async function run($: any, command: string): Promise<{ stdout: string } & Record<string, unknown>> {
  const r = await $.tool.call({ tool: 'Bash', command })
  return r.result
}

test('test mode: a runner with 9 KB output keeps failures and the last 100 lines, and saves the whole', async ($, on) => {
  quiet(on)
  const ledger = state(on)
  const stdout = lines(3000) + 'FAIL src/a.test.ts\n' + lines(6000, 400) + lines(2000, 90_000)
  const writes = engine(on, stdout)
  const got = await run($, 'cd app && npm test')
  expect(writes).toHaveLength(1)
  expect(writes[0]!.text).toBe(stdout)
  expect(got.stdout).toMatch(/^\[company: \d+ lines cut\. Full output: \/sp\/company-out\/[\w-]+\.txt\]\nFAIL src\/a\.test\.ts\n/)
  expect(got.stdout.endsWith(stdout.split('\n').slice(-100).join('\n'))).toBe(true)
  expect(got.stdout.length).toBeLessThan(3000)
  expect(got.interrupted).toBe(false)
  await $.session.end({ ...END })
  expect(ledger().bashcap).toEqual({ added: 0, saved: estimateTokens(stdout.length - got.stdout.length), acted: 1 })
})

test('test mode: 8,192 chars pass unchanged and nothing is written', async ($, on) => {
  quiet(on)
  const small = lines(8192)
  const writes = engine(on, small)
  expect((await run($, 'pytest')).stdout).toBe(small)
  expect(writes).toEqual([])
})

test('test mode: two runners in a chain leave a 9 KB output to the normal cap (unchanged)', async ($, on) => {
  quiet(on)
  const out = lines(9000)
  const writes = engine(on, out)
  expect((await run($, 'npm test && pytest')).stdout).toBe(out)
  expect((await run($, 'make test')).stdout).toBe(out)
  expect(writes).toEqual([])
})

test('test mode: a failing run (isError) is cut and goes out as a deny the model reads as an error', async ($, on) => {
  quiet(on)
  const stdout = 'Exit code 1\n' + lines(3000) + '\nFAIL src/a.test.ts\n' + lines(6000, 400) + lines(2000, 90_000)
  const writes = engine(on, stdout, { error: true })
  const r = await $.tool.call({ tool: 'Bash', command: 'pytest' })
  // The real engine takes no new text on an errored result (live: result must be Bash's record, and
  // core sets isError itself), so the answer is a deny: no `result`, no `isError` of ours.
  expect(r.result).toBeUndefined()
  expect(r.deny).toMatch(/^Exit code 1\n\[company: \d+ lines cut\. Full output: \/sp\/company-out\/[\w-]+\.txt\]\nFAIL src\/a\.test\.ts\n/)
  expect((r.deny ?? '').length).toBeLessThan(3000)
  expect(writes[0]!.text).toBe(stdout)
})

test('an errored run of a non-runner stays as the engine gave it', async ($, on) => {
  quiet(on)
  const stdout = lines(20_000)
  const writes = engine(on, stdout, { error: true })
  expect((await $.tool.call({ tool: 'Bash', command: 'make build' })).text).toBe(stdout)
  expect(writes).toEqual([])
})

test('test mode: output the engine saved (over 30,000 chars) is read back and cut with the engine path', async ($, on) => {
  quiet(on)
  const ledger = state(on)
  const stdout = lines(20_000) + '\nFAIL src/a.test.ts\n' + lines(20_000, 2000) + lines(2000, 90_000)
  const saved = '/p/tool-results/x.txt'
  const writes = engine(on, stdout, { saved, rec: { persistedOutputPath: saved, persistedOutputSize: stdout.length, stdoutHoldsOutputEnd: true } })
  const got = await run($, 'cd app && npm test')
  expect(writes).toEqual([])
  expect(got.stdout).toMatch(new RegExp(`^\\[company: \\d+ lines cut\\. Full output: ${saved}\\]\\nFAIL src/a\\.test\\.ts\\n`))
  expect(got.stdout.endsWith(stdout.split('\n').slice(-100).join('\n'))).toBe(true)
  // The real shape: the engine's saved-output fields are gone, or its mapper would draw the preview again.
  expect(Object.keys(got)).not.toContain('persistedOutputPath')
  expect(Object.keys(got)).not.toContain('persistedOutputSize')
  expect(Object.keys(got)).not.toContain('stdoutHoldsOutputEnd')
  expect(got).toMatchObject({ stderr: '', interrupted: false })
  await $.session.end({ ...END })
  // The model read the 2,300-char preview, so the ledger counts against that, not the 40 KB saved file.
  expect(ledger().bashcap).toEqual({ added: 0, saved: estimateTokens(2319 - got.stdout.length), acted: 1 })
})

test('test mode: a saved output over 2 MB stays as the engine gave it; a non-runner is never read', async ($, on) => {
  quiet(on)
  const stdout = lines(40_000)
  const saved = '/p/tool-results/x.txt'
  engine(on, stdout, { saved, size: 3_000_000, rec: { persistedOutputPath: saved } })
  expect((await run($, 'pytest')).stdout).toBe(stdout.slice(0, 2000))
  expect((await run($, 'make test')).stdout).toBe(stdout.slice(0, 2000))
})

test('test mode: a saved output that cannot be read stays as the engine gave it', async ($, on) => {
  quiet(on)
  const stdout = lines(40_000)
  const saved = '/p/tool-results/x.txt'
  engine(on, stdout, { saved, readFails: true, rec: { persistedOutputPath: saved } })
  expect((await run($, 'pytest')).stdout).toBe(stdout.slice(0, 2000))
})

test('test mode: a chain with a trailing echo is cut', async ($, on) => {
  quiet(on)
  engine(on, lines(9000) + '\nFAIL x\n' + lines(1000, 70_000))
  expect((await run($, 'npm test; echo $?')).stdout).toContain('\nFAIL x\n')
})

test('test mode with economy: 7,000 chars is over the lower threshold', async ($, on) => {
  quiet(on)
  mock.env(on, { COMPANY_OFF: 'bashcap' })
  const ctx: Ctx = { id: 'bashcap', caps: {}, shared: createShared(MODULE_META.map((m) => m.id)) }
  ctx.shared.economy = true
  registerBashcap(on, ctx)
  engine(on, lines(7000))
  await $.session.start({ ...START })
  expect((await run($, 'pytest')).stdout).toContain(' lines cut. Full output: ')
})

test('test mode: when the test cut cannot shrink the text, the normal cut runs', async ($, on) => {
  quiet(on)
  engine(on, 'a'.repeat(13_000))
  const got = (await run($, 'pytest')).stdout
  // One huge line: the test cut windows it to its end and holds the cap.
  expect(got.length).toBeLessThanOrEqual(12_000)
  expect(got).toContain('[company: ')
})

test('test mode: a failed write says not saved', async ($, on) => {
  quiet(on)
  engine(on, lines(3000) + lines(6000, 400), { writeFails: true })
  expect((await run($, 'go test ./...')).stdout).toContain('Full output: not saved]\n')
})
