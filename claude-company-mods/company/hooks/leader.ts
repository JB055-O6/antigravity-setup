// The leader's texts: pure builders, no `$`. The module (modules/leader.ts) builds them once a session.
import { CHARTER_CORE } from './charter'
import { cutCodePoints, type Ctx } from './core'
import { COMPACT, ponytailUltra, type SaverId } from './savers'

// Leader spec 6.3 caps, in chars.
export const MAIN_CAP = 20000
export const SUB_CAP = 8000
export const LINE_CAP = 320
export const LINES_CAP = 1200

// 13.3: the effort rule joins the goal line, so the cap is 240 (was 200).
export const GOAL_LINE =
  'Goal: max quality and max saving at once. Cut waste, never quality. Prove each gain. Work at medium effort. After a failed test or build, retry the step at high effort.'

// The one report rule; the crew prompts point to it.
export const REPORT_RULE =
  "Your final report goes into the main conversation's context and is paid for on every later request: give the answer or result, the proof (file paths with line numbers, the command and its exit status, a short excerpt) and anything unresolved. At most 25 lines. Never paste whole files, full logs or long command output; give a path and the relevant lines instead."

// A module's one line for the leader (rtk, graph hint ...): stored whole, cut at LINE_CAP, an empty text removes it.
export function leaderLine(ctx: Ctx, id: string, text: string): void {
  if (text === '') delete ctx.shared.lines[id]
  else ctx.shared.lines[id] = cutCodePoints(text, LINE_CAP)
}

// The lines in id order; a line that would take the total over LINES_CAP is left out whole.
function joinLines(lines: Record<string, string>): string[] {
  const out: string[] = []
  let total = 0
  for (const id of Object.keys(lines).sort()) {
    const l = lines[id]!
    if (l === '' || total + l.length > LINES_CAP) continue
    total += l.length
    out.push(l)
  }
  return out
}

// The main section: goal line, charter, the four savers (ponytail at ultra), then the module lines.
// Over `cap`, headroom, then caveman, then i-have-adhd swap to their one-line copy; no text is cut.
export function mainSection(t: Record<SaverId, string>, lines: Record<string, string>, cap = MAIN_CAP): string {
  const text = { ...t }
  const build = () =>
    [GOAL_LINE, CHARTER_CORE, ponytailUltra(text.ponytail), text.caveman, text.headroom, text['i-have-adhd'], ...joinLines(lines)].join('\n\n')
  let out = build()
  for (const id of ['headroom', 'caveman', 'i-have-adhd'] as const) {
    if (out.length <= cap) break
    text[id] = COMPACT[id]
    out = build()
  }
  return out
}

// What each subagent gets: goal line, report rule, the compact saver lines, the module lines. No i-have-adhd:
// a subagent reports to the manager, not the client. Full saver texts stay in the main section (spec 13.4).
export function subagentBlock(_t: Record<SaverId, string>, lines: Record<string, string>): string {
  // No rtk line: rtk skips every subagent call, so the line would only cost tokens.
  const { rtk: _rtk, ...rest } = lines
  return [GOAL_LINE, REPORT_RULE, COMPACT.caveman, COMPACT.headroom, COMPACT.ponytail, ...joinLines(rest)].join('\n\n')
}
