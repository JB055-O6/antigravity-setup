import { expect, test } from 'claude-code/testing'
import { dedupeText } from './dedupe'
import { ADHD_SESSION_START, PONYTAIL_SESSION_START } from './fixtures/attachments'

const MAP = 'Codebase map (what already exists; reuse it, read a file only when you need its details):\nhooks/ - a, b\n(2 more folders not listed)'
const PRE = 'SessionStart:startup hook success: '

test('ponytail session text: rules gone, nothing left', () => {
  expect(dedupeText(PONYTAIL_SESSION_START)).toEqual({ text: null, dropped: ['ponytail'] })
})

test('ADHD session text: rules gone, nothing left', () => {
  expect(dedupeText(ADHD_SESSION_START)).toEqual({ text: null, dropped: ['i-have-adhd'] })
})

test('the codebase map stays; the prefix stays; same input, same bytes', () => {
  const withMap = `${PONYTAIL_SESSION_START}\n\n${MAP}`
  const a = dedupeText(withMap)
  expect(a).toEqual({ text: PRE + MAP, dropped: ['ponytail'] })
  expect(dedupeText(withMap).text).toBe(a.text)
})

test('subagent prefix: ponytail rules out, map kept', () => {
  const t = `SubagentStart hook additional context: PONYTAIL MODE ACTIVE — level: full\n\n# Ponytail\n\nrules\n\n${MAP}`
  expect(dedupeText(t)).toEqual({ text: `SubagentStart hook additional context: ${MAP}`, dropped: ['ponytail'] })
})

test('CHANGED and a rules body: dropped; OFF and header-only notes: unchanged', () => {
  expect(dedupeText(`${PRE}PONYTAIL MODE CHANGED — level: ultra\n\n# Ponytail\n\nrules`).dropped).toEqual(['ponytail'])
  for (const t of [`${PRE}PONYTAIL MODE OFF`, `${PRE}PONYTAIL MODE ACTIVE — level: lite. Behavior defined by /ponytail-lite skill.`]) {
    expect(dedupeText(t)).toEqual({ text: t, dropped: [] })
  }
})

test('unknown header, no prefix, empty: unchanged', () => {
  for (const t of [`${PRE}SOMETHING ELSE\n\nrules`, 'PONYTAIL MODE ACTIVE — level: full\n\nrules', '', `${PRE}PONYTAIL MODES ACTIVE x\n\ny`]) {
    expect(dedupeText(t)).toEqual({ text: t, dropped: [] })
  }
})
