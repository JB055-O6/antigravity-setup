// Dedupe (pure): the saver plugins' own texts repeat what the leader carries. Cut the rules, keep what is not a rule.
import type { SaverId } from './savers'

const PREFIX = /^(?:SessionStart:\S+ hook success: |SubagentStart hook additional context: )/
const MAP = 'Codebase map ('

// The text without its rules, and the savers it carried. `text: null` when nothing is left.
// An unknown header, or a header with no rules after it (a mode change or off note), is returned unchanged.
export function dedupeText(text: string): { text: string | null; dropped: SaverId[] } {
  const pre = PREFIX.exec(text)?.[0]
  if (pre === undefined) return { text, dropped: [] }
  const body = text.slice(pre.length)
  const ponytail = /^PONYTAIL MODE (?:ACTIVE|CHANGED|OFF)\b/.test(body)
  if (!ponytail && !body.startsWith('ADHD MODE ACTIVE')) return { text, dropped: [] }
  // Ponytail's header is one line; rules follow after a blank line. No blank line: only a note.
  if (ponytail && !body.includes('\n\n')) return { text, dropped: [] }
  const at = body.indexOf(`\n\n${MAP}`)
  const keep = at >= 0 ? body.slice(at + 2) : body.startsWith(MAP) ? body : ''
  return { text: keep ? pre + keep : null, dropped: [ponytail ? 'ponytail' : 'i-have-adhd'] }
}
