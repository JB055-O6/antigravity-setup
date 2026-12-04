// Leader: the one place prompt text for the company is made. Builds the main section and the subagent block
// once a session (the same bytes after a reload), adds the section at prompt.compose and the block at
// agent.spawn. Other modules give it lines with leaderLine; they never write prompt text.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Hook, MatchedHook, On } from 'claude-code'
import type { StoredLeader } from '../../types'
import { acted, added, beneath, fail, isOn, noteOf, ok, type Ctx } from '../core'
import { GOAL_LINE, MAIN_CAP, SUB_CAP, mainSection, subagentBlock } from '../leader'
import { ready, save } from '../persist'
import { loadSavers } from '../savers'

type Compose = Hook<'prompt.compose'>
type Spawn = MatchedHook<'agent.spawn', {}>
const ID = 'company:leader'
const SAVERS: readonly string[] = ['caveman', 'headroom', 'ponytail', 'i-have-adhd']

// What this session built. $.state outlives a hot reload, so a reload meets the same bytes. Change the tag
// when the fields change.
const EMPTY: StoredLeader = { built: false, main: '', sub: '', source: { caveman: 'bundled', headroom: 'bundled', ponytail: 'bundled', 'i-have-adhd': 'bundled' } }
const leaderAtom = atom({ plugin: 'company', key: 'leader' } as const, EMPTY, { shape: 'leader-1' })

// Keeps the folder of a saver plugin; any other plugin is ignored.
export function noteRoot(roots: Record<string, string>, e: { name: string; root: string }): void {
  if (SAVERS.includes(e.name) && typeof e.root === 'string') roots[e.name] = e.root
}

// The saver plugins' folders, as `plugin.register` gives them (a load holds them; a reload before the first
// compose loses them and the bundled copies serve).
export function registerLeader(on: On, ctx: Ctx): void {
  const roots: Record<string, string> = {}
  // Observe only: company sees the plugins that load after it (setup puts it first).
  on('plugin.register', {}, (_, e, next) => {
    noteRoot(roots, e)
    return next(e)
  })
  on('prompt.compose', {}, async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await leaderCompose($, e, beneath(next), ctx, roots); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
  // The block goes in beneath the router (register.tsx calls this where diet's block used to go): the
  // router classifies the prompt as typed, and the block's words never move a task to another model.
  rosters.set(ctx, roots)
}

// agent.spawn: separate so register.tsx can place it after the router.
export function registerLeaderSpawn(on: On, ctx: Ctx): void {
  const roots = rosters.get(ctx) ?? {}
  on('agent.spawn', {}, async ($, e, next) => {
    await ready($, ctx.shared)
    if (!isOn(ctx)) return next(e)
    try { const r = await leaderSpawn($, e, beneath(next), ctx, roots); ok(ctx); return r } catch (err) { fail(ctx, err); throw err }
  })
}
const rosters = new WeakMap<Ctx, Record<string, string>>()

// Both texts and where each saver text came from, built from the saver files and the module lines.
// No state: the caller keeps the result.
export async function buildTexts($: EngineInterface, roots: Record<string, string>, ctx: Ctx): Promise<StoredLeader> {
  const { text, source } = await loadSavers($, roots)
  const main = mainSection(text, ctx.shared.lines, ctx.caps.section ?? MAIN_CAP)
  const sub = subagentBlock(text, ctx.shared.lines)
  if (sub.length > (ctx.caps.subagentBlock ?? SUB_CAP)) noteOf(ctx, `subagent block is ${sub.length} chars, over its cap`)
  return { built: true, main, sub, source }
}

// The texts of this session: from $.state when built, else built now.
async function built($: EngineInterface, ctx: Ctx, roots: Record<string, string>): Promise<StoredLeader> {
  let v = await read($, leaderAtom)
  if (!v.built) {
    const mine = await buildTexts($, roots, ctx)
    // A second build that raced this one keeps the first one's text.
    await update($, leaderAtom, (cur) => (cur.built ? cur : mine))
    v = await read($, leaderAtom)
  }
  const l = ctx.shared.leader
  l.built = true
  l.main = v.main
  l.sub = v.sub
  l.source = v.source
  return v
}

async function leaderCompose($: EngineInterface, e: Parameters<Compose>[1], next: Parameters<Compose>[2], ctx: Ctx, roots: Record<string, string>) {
  const text = (await built($, ctx, roots)).main
  // Before next: audit, beneath, measures this render with it.
  ctx.shared.ownSections[ID] = text.length
  const result = await next(e)
  try {
    added(ctx, text.length)
    void save($, ctx.shared)
  } catch {
    // Counting is best-effort.
  }
  return { sections: [...result.sections, { id: ID, text, scope: 'session' as const }] }
}

// Not for forks, teammates, resumes or workflow agents. The id is known only in the result.
async function leaderSpawn($: EngineInterface, e: Parameters<Spawn>[1], next: Parameters<Spawn>[2], ctx: Ctx, roots: Record<string, string>) {
  if (e.fork || e.isTeammate || e.resume || e.workflow || typeof e.prompt !== 'string' || e.prompt.includes(GOAL_LINE)) return next(e)
  const result = await addBlock(e, next, ctx, (await built($, ctx, roots)).sub)
  void save($, ctx.shared)
  return result
}

// The prompt with the block after it; the agent is recorded once the spawn went through.
export async function addBlock(e: Parameters<Spawn>[1], next: Parameters<Spawn>[2], ctx: Ctx, block: string) {
  const result = await next({ ...e, prompt: `${e.prompt}\n\n${block}` })
  try {
    if (!result.deny) {
      if (result.agentId !== undefined) ctx.shared.leader.agents.add(result.agentId)
      added(ctx, block.length + 2)
      acted(ctx)
      noteOf(ctx, 'subagent got the leader block')
    }
  } catch {
    // Bookkeeping must never disturb the spawn.
  }
  return result
}
