import { expect, test } from 'claude-code/testing'
import { CHARTER_CORE } from './charter'
import { createShared } from './core'
import { directiveState, directivesNote } from './directives'
import { subagentBlock } from './leader'
import { MODULE_META } from './modules'
import { BUNDLED } from './savers'

test('the charter keeps its precedence and scope lines; the four directives come as full texts after it', () => {
  expect(CHARTER_CORE).toContain('Precedence: correctness')
  expect(CHARTER_CORE).toContain('everything built from now on')
  expect(CHARTER_CORE).not.toContain('1. ponytail (code)')
})

test('every subagent block carries the report rule and three savers, and not i-have-adhd', () => {
  const block = subagentBlock(BUNDLED, {})
  for (const name of ['ponytail', 'headroom', 'caveman', 'At most 25 lines']) expect(block).toContain(name)
  expect(block).not.toContain('i-have-adhd')
})

test('directiveState: six items, the four savers by the leader, then rtk and graphify', () => {
  const s = createShared(MODULE_META.map((m) => m.id))
  s.leader.source = { ponytail: 'bundled', caveman: 'installed', headroom: 'installed', 'i-have-adhd': 'installed' }
  s.health.rtk = { on: false, fails: 0, streak: 0, off: 'not installed' }
  expect(directiveState(s)).toEqual([
    { name: 'ponytail', on: true, why: 'leader (bundled copy)' },
    { name: 'i-have-adhd', on: true, why: 'leader' },
    { name: 'headroom', on: true, why: 'leader' },
    { name: 'caveman', on: true, why: 'leader' },
    { name: 'rtk', on: false, why: 'not installed' },
    { name: 'graphify', on: true, why: 'on' },
  ])
  // rtk found but its mode is off (the default): not on, and the pane says why.
  s.health.rtk = { on: true, fails: 0, streak: 0 }
  // A reload loses the mode: unset counts as off.
  expect(directiveState(s)[4]).toEqual({ name: 'rtk', on: false, why: 'mode off' })
  s.rtkMode = 'off'
  expect(directiveState(s)[4]).toEqual({ name: 'rtk', on: false, why: 'mode off' })
  s.rtkMode = 'light'
  expect(directiveState(s)[4]).toEqual({ name: 'rtk', on: true, why: 'on' })
  s.health.leader.on = false
  expect(directiveState(s).slice(0, 4).every((d) => !d.on)).toBe(true)
})

test('boot check: all four on, some missing, unreadable settings', () => {
  const on = { 'ponytail@ponytail': true, 'i-have-adhd@i-have-adhd': true, 'headroom@synced': true, 'caveman@synced': true }
  expect(directivesNote(on)).toBe('directives 4/4')
  expect(directivesNote({ ...on, 'ponytail@ponytail': false })).toBe('directives 3/4, missing ponytail')
  expect(directivesNote({ 'caveman@x': true })).toBe('directives 1/4, missing ponytail, i-have-adhd, headroom')
  expect(directivesNote(undefined)).toBe('directives 0/4, missing ponytail, i-have-adhd, headroom, caveman')
})
