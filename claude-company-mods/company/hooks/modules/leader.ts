// Leader: the one place prompt text for the company is made. Builds the main section and the subagent block
// once a session (the same bytes after a reload), adds the section at prompt.compose and the block at
// agent.spawn. Other modules give it lines with leaderLine; they never write prompt text.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Hook, MatchedHook, On } from 'claude-code'
import type { StoredLeader } from '../../types'
import { acted, added, beneath, envOff, fail, isOn, noteOf, ok, saved, type Ctx } from '../core'
import { dedupeText } from '../dedupe'
import { GOAL_LINE, MAIN_CAP, SUB_CAP, mainSection, subagentBlock } from '../leader'
import { ready, save } from '../persist'
import { loadSavers } from '../savers'

type Compose = Hook<'prompt.compose'>
type Spawn = MatchedHook<'agent.spawn', {}>
type Attach = MatchedHook<'prompt.attachment', {}>
type SkillText = MatchedHook<'skill.prompt', {}>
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
  on('prompt.attachment', {}, ($, e, next) => (isOn(ctx) ? attachment($, e, next, ctx, roots) : next(e)))
  on('skill.prompt', {}, (_, e, next) => (isOn(ctx) ? skillText(e, next, ctx) : next(e)))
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
  if (main.length > (ctx.caps.section ?? MAIN_CAP)) noteOf(ctx, `main section is ${main.length} chars, over its cap`)
  if (sub.length > (ctx.caps.subagentBlock ?? SUB_CAP)) noteOf(ctx, `subagent block is ${sub.length} chars, over its cap`)
  return { built: true, main, sub, source }
}

// Where the texts of this session are kept between loads: $.state in a session, a plain object in a test.
export type Store = { get: () => Promise<StoredLeader>; put: (mine: StoredLeader) => Promise<StoredLeader> }

export function leaderStore($: EngineInterface): Store {
  return {
    get: () => read($, leaderAtom),
    // A second build that raced this one keeps the first one's text; the value that stands comes back.
    put: (mine) => update($, leaderAtom, (cur) => (cur.built ? cur : mine)),
  }
}

// The texts of this session: this load's copy, else the store's, else built now (and stored).
export async function built($: EngineInterface, ctx: Ctx, roots: Record<string, string>, store: Store): Promise<StoredLeader> {
  const l = ctx.shared.leader
  if (l.built && l.main !== undefined && l.sub !== undefined && l.source !== undefined) return { built: true, main: l.main, sub: l.sub, source: l.source }
  let v = await store.get()
  if (!v.built) v = await store.put(await buildTexts($, roots, ctx))
  l.built = true
  l.main = v.main
  l.sub = v.sub
  l.source = v.source
  return v
}

async function leaderCompose($: EngineInterface, e: Parameters<Compose>[1], next: Parameters<Compose>[2], ctx: Ctx, roots: Record<string, string>) {
  const text = (await built($, ctx, roots, leaderStore($))).main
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
  const result = await addBlock(e, next, ctx, (await built($, ctx, roots, leaderStore($))).sub)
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

// A saver plugin's own hook text repeats the leader's copy: cut its rules. Only a settings hook's text. In the
// main loop the SessionStart texts come before the first compose, so the leader's texts are built (or read) now;
// they are the same bytes the compose adds. A subagent loses them only when its id got the block. Any doubt
// passes the engine's text through (a lost rule is worse than a duplicate).
async function attachment($: EngineInterface, e: Parameters<Attach>[1], next: Parameters<Attach>[2], ctx: Ctx, roots: Record<string, string>) {
  const r = await next(e)
  try {
    if (e.origin.kind !== 'hook' || typeof e.text !== 'string' || r.text !== e.text) return r
    const d = dedupeText(e.text)
    if (d.dropped.length === 0) return r
    // The SessionStart texts can come before this session's start hook has read COMPANY_OFF: read it here.
    await ready($, ctx.shared)
    if (!isOn(ctx) || envOff(await $.env.get('COMPANY_OFF')).includes('leader')) return r
    if (e.agentId === undefined ? !(await built($, ctx, roots, leaderStore($))).built : !ctx.shared.leader.agents.has(e.agentId)) return r
    saved(ctx, Math.ceil((e.text.length - (d.text?.length ?? 0)) / 4))
    acted(ctx)
    return { text: d.text }
  } catch {
    return r
  }
}

const SKILLS = ['caveman', 'headroom', 'ponytail', 'i-have-adhd']

// A saver skill typed or called: the rules are already in the request. The text the client typed stays.
async function skillText(e: Parameters<SkillText>[1], next: Parameters<SkillText>[2], ctx: Ctx) {
  const r = await next(e)
  try {
    if (!SKILLS.includes(e.skill.split(':').pop() ?? '') || r.text !== e.text || !ctx.shared.leader.built) return r
    const arg = /\n\nARGUMENTS: ([\s\S]*)$/.exec(e.text)?.[1]
    saved(ctx, Math.ceil(Math.max(0, e.text.length - 60) / 4))
    acted(ctx)
    return { text: `${e.skill.split(':').pop()} is already active (company leader).${arg === undefined ? '' : `\n\nARGUMENTS: ${arg}`}` }
  } catch {
    return r
  }
}
