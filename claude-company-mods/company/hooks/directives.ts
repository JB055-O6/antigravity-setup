import type { Shared } from './core'
import type { SaverId } from './savers'
// The four saver plugins whose rules the leader carries, so they hold even when a plugin is off.
export const DIRECTIVE_PLUGINS = ['ponytail', 'i-have-adhd', 'headroom', 'caveman'] as const

// The six things the leader carries or uses: the four savers (on while the leader is on; the why says
// whether the text is the installed plugin's or the bundled copy), then rtk and graphify (on, or why not).
export function directiveState(s: Pick<Shared, 'health' | 'leader' | 'rtkMode'>): { name: string; on: boolean; why: string }[] {
  const lead = s.health.leader.on
  const saver = (name: string) => ({ name, on: lead, why: s.leader.source?.[name as SaverId] === 'bundled' ? 'leader (bundled copy)' : 'leader' })
  const tool = (name: string, id: 'rtk' | 'graph') => {
    const h = s.health[id]
    return { name, on: h.on, why: h.on ? 'on' : (h.off ?? 'off') }
  }
  const rtk = tool('rtk', 'rtk')
  const rtkOff = rtk.on && (s.rtkMode ?? 'off') === 'off'
  return [...DIRECTIVE_PLUGINS.map(saver), rtkOff ? { name: 'rtk', on: false, why: 'mode off' } : rtk, tool('graphify', 'graph')]
}

// One status note: "directives 4/4" or "directives 3/4, missing ponytail".
export function directivesNote(enabled: unknown, loaded: readonly string[] = []): string {
  const on = new Set<string>(loaded.map((id) => id.split('@')[0] ?? id))
  if (enabled && typeof enabled === 'object') {
    for (const [id, v] of Object.entries(enabled as Record<string, unknown>)) if (v === true) on.add(id.split('@')[0] ?? id)
  }
  const missing = DIRECTIVE_PLUGINS.filter((n) => !on.has(n))
  const head = `directives ${DIRECTIVE_PLUGINS.length - missing.length}/${DIRECTIVE_PLUGINS.length}`
  return missing.length ? `${head}, missing ${missing.join(', ')}` : head
}
