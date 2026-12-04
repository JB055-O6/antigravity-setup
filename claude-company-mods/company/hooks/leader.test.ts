import { expect, test } from 'claude-code/testing'
import { CHARTER_CORE } from './charter'
import { createShared, type Ctx } from './core'
import { GOAL_LINE, LINES_CAP, LINE_CAP, MAIN_CAP, SUB_CAP, leaderLine, mainSection, subagentBlock } from './leader'
import { MODULE_META } from './modules'
import { BUNDLED, COMPACT, ponytailUltra, type SaverId } from './savers'

const ctx = (): Ctx => ({ id: 'leader', caps: {}, shared: createShared(MODULE_META.map((m) => m.id)) })
const full = (ctx0: Ctx) => ctx0.shared.lines
const IDS: SaverId[] = ['ponytail', 'caveman', 'headroom', 'i-have-adhd']
const fake = (n: Partial<Record<SaverId, number>>): Record<SaverId, string> =>
  Object.fromEntries(IDS.map((id) => [id, `<${id}>`.padEnd(n[id] ?? BUNDLED[id].length, id[0])])) as Record<SaverId, string>

// Every module id, each with a line over the cap: the worst case for the sizes.
function worstLines(): Record<string, string> {
  const c = ctx()
  for (const m of MODULE_META) leaderLine(c, m.id, `${m.id}: ${'x'.repeat(400)}`)
  return full(c)
}

test('the goal line is short and carries the effort rule', () => {
  expect(GOAL_LINE.length).toBeLessThanOrEqual(240)
  expect(GOAL_LINE.startsWith('Goal: max quality and max saving at once.')).toBe(true)
  expect(GOAL_LINE).toContain('Work at medium effort. After a failed test or build, retry the step at high effort.')
})

test('CHARTER_CORE has rules 1 to 21 and no core directive one-liners', () => {
  for (let n = 1; n <= 21; n++) expect(new RegExp(`\\b${n}\\. `).test(CHARTER_CORE)).toBe(true)
  expect(CHARTER_CORE).toContain('Precedence: correctness')
  expect(CHARTER_CORE).toContain('everything built from now on')
  expect(CHARTER_CORE).not.toContain('1. ponytail (code)')
  expect(CHARTER_CORE).toContain('## Delegation')
})

test('main section: goal line, charter, ponytail ultra, caveman, headroom, i-have-adhd, then lines by id', () => {
  const lines = { rtk: 'rtk: use it.', graph: 'graph: hint.' }
  const s = mainSection({ ...BUNDLED }, lines)
  expect(s.startsWith(GOAL_LINE)).toBe(true)
  const at = [CHARTER_CORE, ponytailUltra(BUNDLED.ponytail), BUNDLED.caveman, BUNDLED.headroom, BUNDLED['i-have-adhd'], 'graph: hint.', 'rtk: use it.'].map((t) => s.indexOf(t))
  expect(at.every((i) => i > 0)).toBe(true)
  expect(at).toEqual([...at].sort((a, b) => a - b))
  for (let n = 1; n <= 21; n++) expect(new RegExp(`\\b${n}\\. `).test(s)).toBe(true)
})

test('worst case: real texts and every line stay under both caps', () => {
  const lines = worstLines()
  const main = mainSection({ ...BUNDLED }, lines)
  const sub = subagentBlock({ ...BUNDLED }, lines)
  expect(main.length).toBeLessThanOrEqual(MAIN_CAP)
  expect(sub.length).toBeLessThanOrEqual(SUB_CAP)
  // The subagent block is about 2,000 chars with the module lines at their cap.
  expect(sub.length).toBeLessThanOrEqual(2600)
  expect(main).toContain(BUNDLED['i-have-adhd'])
})

test('subagent block: goal line first, report rule, compact savers, no i-have-adhd, no full bodies', () => {
  const sub = subagentBlock({ ...BUNDLED }, { graph: 'graph: hint.' })
  expect(sub.startsWith(GOAL_LINE)).toBe(true)
  expect(sub).toMatch(/At most 25 lines/)
  for (const id of ['caveman', 'headroom', 'ponytail'] as const) expect(sub).toContain(COMPACT[id])
  expect(sub).not.toContain(COMPACT['i-have-adhd'])
  expect(sub).not.toContain('ADHD')
  expect(sub).not.toContain(BUNDLED.caveman.slice(0, 80))
  expect(sub.endsWith('graph: hint.')).toBe(true)
})

test('the rtk line is in the main section and not in the subagent block', () => {
  const lines = { rtk: 'RTK is on: line.', graph: 'graph: hint.' }
  expect(mainSection({ ...BUNDLED }, lines)).toContain('RTK is on: line.')
  const sub = subagentBlock({ ...BUNDLED }, lines)
  expect(sub).not.toContain('RTK is on')
  expect(sub).toContain('graph: hint.')
})

test('over the cap, headroom goes compact first, then caveman, then i-have-adhd; a text is whole or compact', () => {
  const base = mainSection(fake({ headroom: 1 }), {}).length
  const t = fake({ ponytail: 3000, caveman: 2000, headroom: 6000, 'i-have-adhd': 7000 })
  const plain = mainSection(t, {}, 1e9)
  expect(plain.length).toBeGreaterThan(base)
  // Cap just under the full size: headroom only.
  let s = mainSection(t, {}, plain.length - 1)
  expect(s).toContain(COMPACT.headroom)
  expect(s).toContain(t.caveman)
  expect(s).toContain(t['i-have-adhd'])
  // Under the size without headroom's body: caveman too.
  const noHead = mainSection({ ...t, headroom: COMPACT.headroom }, {}, 1e9).length
  s = mainSection(t, {}, noHead - 1)
  expect(s).toContain(COMPACT.caveman)
  expect(s).toContain(t['i-have-adhd'])
  // Then i-have-adhd.
  const noCave = mainSection({ ...t, headroom: COMPACT.headroom, caveman: COMPACT.caveman }, {}, 1e9).length
  s = mainSection(t, {}, noCave - 1)
  expect(s).toContain(COMPACT['i-have-adhd'])
  expect(s).not.toContain(t['i-have-adhd'].slice(0, 200))
  // Nothing helps any more: every saver is compact and the text is kept whole (charter and goal line stay).
  s = mainSection(t, {}, 100)
  expect(s.startsWith(GOAL_LINE)).toBe(true)
  expect(s).toContain(CHARTER_CORE)
  for (const id of IDS.filter((i) => i !== 'ponytail')) expect(s).toContain(COMPACT[id])
  expect(s).toContain(ponytailUltra(t.ponytail))
})

test('leaderLine caps one line at 320 chars, drops an empty one, and the lines keep 1,200 chars in all', () => {
  const c = ctx()
  leaderLine(c, 'rtk', 'r'.repeat(500))
  expect(c.shared.lines.rtk!.length).toBe(LINE_CAP)
  leaderLine(c, 'rtk', '')
  expect(c.shared.lines.rtk).toBeUndefined()
  // A code point is not split.
  leaderLine(c, 'graph', '🙂'.repeat(400))
  expect(c.shared.lines.graph).toBe('🙂'.repeat(LINE_CAP))
  const lines = worstLines()
  const body = mainSection({ ...BUNDLED }, lines).slice(mainSection({ ...BUNDLED }, {}).length)
  expect(body.length).toBeLessThanOrEqual(LINES_CAP + 20)
  // Whole lines, sorted by id: audit comes first, then bashcap ...
  expect(body.indexOf('audit: ')).toBeLessThan(body.indexOf('bashcap: '))
  expect(body).not.toMatch(/x{321}/)
})
