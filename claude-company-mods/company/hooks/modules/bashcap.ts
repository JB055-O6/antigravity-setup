// Bash cap: cuts huge Bash output, main loop and subagents alike. It keeps the head, the tail and
// the error lines, and saves the whole output under the session scratchpad until the session ends.
import type { EngineInterface, MatchedHook, On } from 'claude-code'
import { capLimits, cutOutput, cutTestOutput, deleteArgv, dropNotice, isTestRun, kb, outDir, TEST_OVER } from '../bashcut'
import { acted, added, beneath, estimateTokens, fail, isOn, noteOf, ok, saved, type Ctx } from '../core'
import { showStatus } from '../host'
import { ready, save } from '../persist'

type Bash = MatchedHook<'tool.call', { readonly tool: 'Bash' }>

// The delete's bound at session end: the whole chain has 1.5 s, and the final flush takes up to 1 s.
const DROP_MS = 400
// The most of an engine-saved output that a test run reads back, in bytes.
const SAVED_MAX = 2_097_152

export function registerBashcap(on: On, ctx: Ctx): void {
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await bashcapCall($, e, beneath(next), ctx); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
  // No isOn pass-through: outputs saved before the breaker turned the module off still go.
  // Nothing to count: dropOutputs never throws, and an error from `next` is the engine's.
  on('session.end', {}, async ($, e, next) => {
    try {
      return await next(e)
    } finally {
      await dropOutputs($)
    }
  })
}

// After `next`: an output over the threshold is cut, then saved whole. Left alone: an image, and
// (for any command but a test runner) an errored result, which the engine cuts near 10 KB itself, and
// output over 30,000 chars, which the engine saved and shows as a preview. A test runner is cut in
// all three cases, so a failing run keeps its failures: an error goes out as a deny (the model reads it
// as an error), and a saved output is read back (up to SAVED_MAX) and cut with the engine's path.
async function bashcapCall($: EngineInterface, e: Parameters<Bash>[1], next: Parameters<Bash>[2], ctx: Ctx) {
  const r = await next(e)
  if (r.deny !== undefined) return r
  const test = typeof e.command === 'string' && isTestRun(e.command)
  const lim = capLimits(ctx.shared.economy)
  const rec = r.isError ? undefined : r.result
  let text: string | undefined
  let engineSaved: string | undefined
  let seen: number
  if (r.isError) {
    // The text the model reads; `result` is the stored error text or nothing.
    text = typeof r.text === 'string' ? r.text : typeof r.result === 'string' ? r.result : undefined
    if (!test) return r
    seen = text?.length ?? 0
  } else {
    if (typeof rec?.stdout !== 'string' || rec.isImage) return r
    // The model read r.text: for a saved output, the engine's short preview.
    seen = typeof r.text === 'string' ? r.text.length : rec.stdout.length
    if (rec.persistedOutputPath === undefined) text = rec.stdout
    else if (!test) return r
    else {
      engineSaved = rec.persistedOutputPath
      text = await readSaved($, engineSaved)
    }
  }
  // A test runner's output has its own threshold (8 KB) and cut: the failures and the tail.
  // The engine joins stderr into stdout (V11 probe), so stdout is the whole output.
  if (text === undefined || text.length <= (test ? Math.min(TEST_OVER, lim.over) : lim.over)) return r
  const whole = text
  const path = engineSaved ?? (await outPath($, e.tool_use_id))
  const cutIt = (p: string | undefined) => {
    const t = test ? cutTestOutput(whole, p, lim.over) : undefined
    return t?.cut ? t : cutOutput(whole, p === undefined ? lim : { ...lim, path: p })
  }
  let c = cutIt(path)
  if (!c.cut) return r
  // Saved only once the cut is sure, so no file is left unused. A failed write is an expected case:
  // the marker then says "not saved", which is shorter than a path, so the cut still holds.
  if (engineSaved === undefined && path !== undefined && !(await $.fs.write(path, whole).then(() => true, () => false))) c = cutIt(undefined)
  try {
    acted(ctx)
    // What the model read before: the output, or the engine's short preview of a saved one.
    const diff = (engineSaved === undefined ? c.originalChars : seen) - c.keptChars
    if (diff >= 0) saved(ctx, estimateTokens(diff))
    else added(ctx, -diff)
    noteOf(ctx, `Bash output cut: Claude sees ${kb(c.keptChars)} KB of ${kb(c.originalChars)} KB`)
    showStatus($, ctx.shared)
    void save($, ctx.shared)
  } catch {
    // Counting is best-effort.
  }
  // A new answer without core's `ref`: core maps this record for the model as the tool's result.
  // The engine takes no new text on an errored result (core sets isError and text, and checks `result`
  // against Bash's record). A deny reaches the model as an error result: proved live (live15e.sh).
  // The engine's first line, `Exit code N`, goes first again.
  if (r.isError) return { deny: `${/^Exit code \d+\n/.exec(whole)?.[0] ?? ''}${c.text}`.trimEnd() }
  // The engine's saved-output fields go, or its mapper shows the short preview again.
  const plain: Record<string, unknown> = { ...rec, stdout: c.text }
  for (const k of ['persistedOutputPath', 'persistedOutputSize', 'stdoutHoldsOutputEnd']) delete plain[k]
  return { result: plain as typeof rec, context: r.context }
}

// A saved output's text, or undefined when it is over SAVED_MAX or unreadable (the engine's answer stays).
async function readSaved($: EngineInterface, path: string): Promise<string | undefined> {
  try {
    if ((await $.fs.stat(path)).size > SAVED_MAX) return undefined
    return await $.fs.read(path)
  } catch {
    return undefined
  }
}

// `<scratchpad>/company-out/<tool_use_id>.txt`, or undefined when there is no scratchpad.
async function outPath($: EngineInterface, id: string): Promise<string | undefined> {
  try {
    const dir = outDir((await $.session.info()).scratchpadDir)
    return dir === undefined ? undefined : `${dir}/${id.replace(/[^\w-]/g, '_') || 'output'}.txt`
  } catch {
    return undefined
  }
}

// Deletes `<scratchpad>/company-out`. Never throws. The outputs may hold secrets, so a folder
// that is still there afterwards gets one chat notice that names it.
async function dropOutputs($: EngineInterface): Promise<void> {
  let dir: string | undefined
  let argv: string[]
  try {
    const info = await $.session.info()
    dir = outDir(info.scratchpadDir)
    if (dir === undefined || !(await $.fs.exists(dir))) return
    argv = deleteArgv(dir, info.platform)
  } catch {
    // Nothing known to delete.
    return
  }
  try {
    await $.process.run(argv, { timeoutMs: DROP_MS })
  } catch {
    // A missing command, a refusal or a timeout: the check below tells.
  }
  try {
    // An exit code alone does not prove it: `rmdir /s` can end 0 with files left.
    if (!(await $.fs.exists(dir))) return
  } catch {
    // Unknown: tell the user.
  }
  try {
    await $.session.append({ message: { type: 'system', content: [{ type: 'text', text: dropNotice(dir) }] } })
  } catch {
    // No chat to post in.
  }
}
