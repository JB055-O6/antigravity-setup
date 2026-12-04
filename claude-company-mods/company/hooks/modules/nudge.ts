// Nudge: one toast when the main conversation's context passes 60% of its window.
// Every request sends the whole context again: /compact makes each later request smaller.
import type { EngineInterface, Hook, On } from 'claude-code'
import { acted, beneath, fail, isOn, ok, type Ctx, type Shared } from '../core'
import { ready, save } from '../persist'

type Complete = Hook<'turn.complete'>
type Compact = Hook<'session.compact'>
type Submit = Hook<'prompt.submit'>

const AT = 60
const REARM = 50
// Sessions that got the toast for this crossing; a fill under REARM or a compaction clears it.
const nudged = new WeakSet<Shared>()
const IDLE_MS = 60 * 60_000
const IDLE_TOKENS = 100_000
// shortcut: kept in memory only, so a resumed session or a hot reload has no earlier prompt and never toasts; persist it when core.ts allows.
// When each session's previous prompt or main turn end came, in clock ms; a gap shows its toast once because the clock moves on at every prompt.
const lastPrompt = new WeakMap<Shared, number>()

export function registerNudge(on: On, ctx: Ctx): void {
  on('turn.complete', {}, async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await nudgeComplete($, e, beneath(next), ctx); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
  // After `next`, so the prompt is never held; the toast is best-effort.
  on('prompt.submit', {}, async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await nudgeSubmit($, e, beneath(next), ctx); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
  on('session.compact', async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await nudgeCompact(e, beneath(next), ctx); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
}

async function nudgeComplete($: EngineInterface, e: Parameters<Complete>[1], next: Parameters<Complete>[2], ctx: Ctx) {
  const r = await next(e)
  // A subagent has its own context; the person compacts only the main one.
  if (e.agentId !== undefined) return r
  // The cache is warm until the turn ends: a long turn is no idle gap.
  try {
    lastPrompt.set(ctx.shared, Number(await $.clock.now()))
  } catch {
    // No clock: the next prompt stamps it.
  }
  let percent: number | undefined
  try {
    const c = (await $.session.usage()).context
    // No window, or no response yet in this window: no fill to read (expected, not a fault).
    if ((c?.window ?? 0) > 0) percent = c.percent
  } catch {
    // No reading: the next turn brings one.
  }
  if (typeof percent !== 'number') return r
  const st = ctx.shared
  if (percent < REARM) nudged.delete(st)
  else if (percent >= AT && !nudged.has(st)) {
    nudged.add(st)
    try {
      $.ui.toast(`Context is ${percent} % full. Type /compact to make it smaller.`)
    } catch {
      // A toast failing changes nothing.
    }
    acted(ctx)
    void save($, st)
  }
  return r
}

async function nudgeSubmit($: EngineInterface, e: Parameters<Submit>[1], next: Parameters<Submit>[2], ctx: Ctx) {
  const r = await next(e)
  // A prompt the person does not see as typed does not move the clock.
  if (r.drop !== undefined || e.isMeta) return r
  const st = ctx.shared
  let tokens: number | undefined
  let now: number
  try {
    now = Number(await $.clock.now())
    const c = (await $.session.usage()).context
    if (typeof c?.tokens === 'number') tokens = c.tokens
  } catch {
    return r
  }
  const was = lastPrompt.get(st)
  lastPrompt.set(st, now)
  const person = e.origin.kind === 'composer' || e.origin.kind === 'bridge'
  if (person && was !== undefined && now - was > IDLE_MS && (tokens ?? 0) > IDLE_TOKENS) {
    try {
      $.ui.toast('Long break: write a short hand-off, then /clear. The next request re-writes the whole cache.')
    } catch {
      // A toast failing changes nothing.
    }
    acted(ctx)
    void save($, st)
  }
  return r
}

// A compaction of the main conversation that stands makes the context small: the next crossing toasts.
async function nudgeCompact(e: Parameters<Compact>[1], next: Parameters<Compact>[2], ctx: Ctx) {
  const r = await next(e)
  if (e.agentId === undefined && e.trigger !== 'precompute' && r.skip === undefined) nudged.delete(ctx.shared)
  return r
}
