import type { EngineInterface, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { CHARTER_CORE } from '../charter'
import { createShared, type Ctx } from '../core'
import { GOAL_LINE, MAIN_CAP, SUB_CAP, leaderLine, subagentBlock } from '../leader'
import { SKILL_MD } from '../fixtures/skills'
import { BUNDLED, ponytailUltra } from '../savers'
import { MODULE_META } from '.'
import { addBlock, built, buildTexts, noteRoot, type Store } from './leader'

const ENGINE = { plugin: 'engine', tier: 'core' } as const
const COMPOSE = { model: 'opus', promptModel: 'opus', surfaces: ['terminal'], tools: ['Bash'], outputStyle: null, traits: [] } as const
const END = { reason: 'prompt_input_exit', sessionId: 's1', resume: { id: 's1' } } as const
const SPAWN = {
  tool_use_id: 'tu1', prompt: 'Find where the config is loaded.', description: 'Find where the config is loaded', subagentType: 'general-purpose',
  provider: ENGINE, parentModel: 'opus', background: false, fork: false,
} as const
const STORED = { built: true, main: 'SEEDED MAIN', sub: 'SEEDED SUB', source: { caveman: 'bundled', headroom: 'bundled', ponytail: 'bundled', 'i-have-adhd': 'bundled' } }

// Hooks here stand for the engine beneath the plugin. $.state for company is an object the test reads,
// as the host keeps it (a value and a version per key); a seeded `leader` stands for what an earlier load left.
function quiet(on: On, seed: Record<string, unknown> = {}, off = 'graph,rtk') {
  mock.store(on)
  mock.env(on, { COMPANY_OFF: off })
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'engine intro', scope: 'shared' }] }))
  const held: Record<string, { value: unknown; version: number }> = {}
  for (const [k, v] of Object.entries(seed)) held[k] = { value: v, version: 1 }
  on('state.get', (_, e, next) => (e.plugin === 'company' ? { value: held[e.key] ?? { value: undefined, version: 0 } } : next(e)))
  on('state.set', (_, e, next) => {
    if (e.plugin !== 'company') return next(e)
    const was = held[e.key] ?? { value: undefined, version: 0 }
    if (e.ifVersion !== undefined && e.ifVersion !== was.version) return { value: { isSet: false, version: was.version } }
    held[e.key] = { value: e.value, version: was.version + 1 }
    return { value: { isSet: true, version: was.version + 1 } }
  })
  return held
}
const ledger = (held: Record<string, { value: unknown }>) => (held.ledger!.value as { value: Record<string, { added: number; saved: number; acted: number }> }).value
const spawns = (on: On) => {
  const seen: Array<{ model?: string; prompt: string }> = []
  on('agent.spawn', (_, e) => (seen.push(e), { model: e.model ?? 'inherit', agentId: `a${seen.length}` }))
  return seen
}

test('compose: the leader section comes last, scope session, from the bundled texts', async ($, on) => {
  const held = quiet(on)
  const r = await $.prompt.compose(COMPOSE)
  expect(r.sections.map((s) => s.id)).toEqual(['intro', 'company:leader'])
  const s = r.sections[1]!
  expect(s.scope).toBe('session')
  expect(s.text.startsWith(GOAL_LINE)).toBe(true)
  expect(s.text).toContain(CHARTER_CORE)
  expect(s.text).toContain(ponytailUltra(BUNDLED.ponytail))
  expect(s.text).toContain(BUNDLED.caveman)
  expect(s.text).toContain(BUNDLED['i-have-adhd'])
  expect(s.text.length).toBeLessThanOrEqual(MAIN_CAP)
  await $.session.end({ ...END })
  expect(ledger(held).leader).toEqual({ added: Math.ceil(s.text.length / 4), saved: 0, acted: 0 })
  // The texts are in $.state for a reload.
  expect((held.leader!.value as { shape: string; value: { main: string } }).value.main).toBe(s.text)
})

test('compose twice, and after a reload (the texts in $.state): the same bytes', async ($, on) => {
  const held = quiet(on)
  const a = (await $.prompt.compose(COMPOSE)).sections[1]!.text
  const b = (await $.prompt.compose(COMPOSE)).sections[1]!.text
  expect(b).toBe(a)
  expect((held.leader!.value as { value: { built: boolean } }).value.built).toBe(true)
})

test('a reload meets the stored texts: the section and the block are those bytes, not a new build', async ($, on) => {
  quiet(on, { leader: { shape: 'leader-1', value: STORED } })
  const seen = spawns(on)
  expect((await $.prompt.compose(COMPOSE)).sections[1]!.text).toBe('SEEDED MAIN')
  await $.agent.spawn({ ...SPAWN, subagentType: 'company:builder' })
  expect(seen[0]!.prompt).toBe(`${SPAWN.prompt}\n\nSEEDED SUB`)
})

test('a stored value of another shape is a blank: the leader builds', async ($, on) => {
  quiet(on, { leader: { shape: 'leader-0', value: STORED } })
  expect((await $.prompt.compose(COMPOSE)).sections[1]!.text.startsWith(GOAL_LINE)).toBe(true)
})

test('spawn: the block goes in once; a prompt that has it gets none; the router saw the prompt as typed', async ($, on) => {
  const held = quiet(on)
  on('agent.offer', () => ({ isOffered: true }))
  const seen = spawns(on)
  await $.prompt.compose(COMPOSE)
  const block = subagentBlock(BUNDLED, {})
  await $.agent.spawn({ ...SPAWN })
  expect(seen[0]!.prompt).toBe(`${SPAWN.prompt}\n\n${block}`)
  // A lookup stays on Haiku: the block's words (test, build, plan ...) never reach the router.
  expect(seen[0]!.model).toBe('haiku')
  await $.agent.spawn({ ...SPAWN, prompt: seen[0]!.prompt })
  expect(seen[1]!.prompt).toBe(seen[0]!.prompt)
  await $.session.end({ ...END })
  expect(ledger(held).leader!.acted).toBe(1)
})

test('spawn before any compose builds the texts first; the compose then gives the same bytes', async ($, on) => {
  quiet(on)
  const seen = spawns(on)
  await $.agent.spawn({ ...SPAWN })
  expect(seen[0]!.prompt).toContain(GOAL_LINE)
  expect(seen[0]!.prompt.endsWith(subagentBlock(BUNDLED, {}))).toBe(true)
  const text = (await $.prompt.compose(COMPOSE)).sections[1]!.text
  expect(text.startsWith(GOAL_LINE)).toBe(true)
  expect(text.length).toBeGreaterThan(MAIN_CAP / 2)
})

test('spawn: a fork, teammate, resume or workflow agent gets no block', async ($, on) => {
  const held = quiet(on)
  const seen = spawns(on)
  await $.prompt.compose(COMPOSE)
  await $.agent.spawn({ ...SPAWN, fork: true })
  await $.agent.spawn({ ...SPAWN, isTeammate: true } as never)
  await $.agent.spawn({ ...SPAWN, resume: { agentId: 'x' } } as never)
  await $.agent.spawn({ ...SPAWN, workflow: { name: 'w' } } as never)
  expect(seen.map((s) => s.prompt)).toEqual([SPAWN.prompt, SPAWN.prompt, SPAWN.prompt, SPAWN.prompt])
  await $.session.end({ ...END })
  expect(ledger(held).leader!.acted).toBe(0)
})

test('the leader off: no section and no block', async ($, on) => {
  quiet(on, {}, 'leader,graph,rtk')
  const seen = spawns(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await $.prompt.compose(COMPOSE)).sections.map((s) => s.id)).toEqual(['intro'])
  await $.agent.spawn({ ...SPAWN })
  expect(seen[0]!.prompt).toBe(SPAWN.prompt)
})

// The agent is recorded only when the block went in and the spawn was not denied.
test('addBlock: records the agent id; a denied spawn records none', async () => {
  const ctx: Ctx = { id: 'leader', caps: {}, shared: createShared(MODULE_META.map((m) => m.id)) }
  const e = { ...SPAWN } as never
  const got: string[] = []
  await addBlock(e, ((x: { prompt: string }) => (got.push(x.prompt), { model: 'sonnet', agentId: 'a1' })) as never, ctx, 'BLOCK')
  expect(got).toEqual([`${SPAWN.prompt}\n\nBLOCK`])
  expect([...ctx.shared.leader.agents]).toEqual(['a1'])
  await addBlock(e, (() => ({ deny: 'no' })) as never, ctx, 'BLOCK')
  expect([...ctx.shared.leader.agents]).toEqual(['a1'])
  expect(ctx.shared.ledger.leader.acted).toBe(1)
})

test('noteRoot keeps the four savers and nothing else', () => {
  const roots: Record<string, string> = {}
  for (const name of ['ponytail', 'caveman', 'headroom', 'i-have-adhd', 'grill', 'superpowers']) noteRoot(roots, { name, root: `/p/${name}` })
  expect(Object.keys(roots).sort()).toEqual(['caveman', 'headroom', 'i-have-adhd', 'ponytail'])
})

// The engine's fs beneath loadSavers: a SKILL.md at its real path, answered as bytes.
function fsOf(files: Record<string, string>): EngineInterface {
  const fs = {
    stat: async (path: string) => ({ kind: path in files ? 'file' : 'dir', size: 0, mtimeMs: 0, isLink: false, realPath: path }),
    read: async (path: string) => {
      if (!(path in files)) throw new Error(`ENOENT ${path}`)
      return { base64: btoa(String.fromCharCode(...new TextEncoder().encode(files[path]!))) }
    },
  }
  return { fs } as unknown as EngineInterface
}

test('buildTexts: an installed saver text goes into the main text, a module line into both; a missing file gives its bundled copy', async () => {
  const ctx: Ctx = { id: 'leader', caps: { section: MAIN_CAP, subagentBlock: SUB_CAP, lines: 1200 }, shared: createShared(MODULE_META.map((m) => m.id)) }
  leaderLine(ctx, 'graph', 'graph: a hint.')
  const md = SKILL_MD.caveman.replace('User want simple talk.', 'User want simple talk. EXTRA.')
  const roots = { caveman: '/leader-t/caveman', headroom: '/leader-t/gone' }
  const out = await buildTexts(fsOf({ '/leader-t/caveman/skills/caveman/SKILL.md': md }), roots, ctx)
  expect(out.built).toBe(true)
  expect(out.main).toContain('EXTRA.')
  expect(out.main).toContain(BUNDLED.headroom)
  expect(out.main).toContain('graph: a hint.')
  expect(out.sub).toContain('graph: a hint.')
  expect(out.sub).not.toContain('EXTRA.')
  expect(out.source).toEqual({ caveman: 'installed', headroom: 'bundled', ponytail: 'bundled', 'i-have-adhd': 'bundled' })
})

// A store in memory, as $.state holds the atom for a session.
function memoryStore(): Store & { held: () => unknown } {
  let v: StoredLeaderT = { built: false, main: '', sub: '', source: { caveman: 'bundled', headroom: 'bundled', ponytail: 'bundled', 'i-have-adhd': 'bundled' } }
  return { get: async () => v, put: async (mine) => (v = v.built ? v : mine), held: () => v }
}
type StoredLeaderT = Parameters<Store['put']>[0]

test('built: a plugin file that changes mid-session, and a reload, give the stored bytes', async () => {
  const root = '/leader-t2/caveman'
  const file = `${root}/skills/caveman/SKILL.md`
  const files: Record<string, string> = { [file]: SKILL_MD.caveman }
  const eng = fsOf(files)
  const store = memoryStore()
  const mk = (): Ctx => ({ id: 'leader', caps: {}, shared: createShared(MODULE_META.map((m) => m.id)) })
  const ctx = mk()
  const one = await built(eng, ctx, { caveman: root }, store)
  expect(one.source.caveman).toBe('installed')
  // The plugin updates its SKILL.md.
  files[file] = SKILL_MD.caveman.replace('User want simple talk.', 'User want NEW talk.')
  expect(await built(eng, ctx, { caveman: root }, store)).toEqual(one)
  // A reload: a new load with a blank Shared and no roots meets the stored texts.
  const again = await built(eng, mk(), {}, store)
  expect(again.main).toBe(one.main)
  expect(again.sub).toBe(one.sub)
  expect(one.main).not.toContain('NEW talk.')
  // Even a store that is written first by another load wins the race: the first text stands.
  const raced = memoryStore()
  await raced.put({ ...one, main: 'FIRST' })
  expect((await built(eng, mk(), { caveman: root }, raced)).main).toBe('FIRST')
})
