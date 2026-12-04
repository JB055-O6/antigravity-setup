export type PanelLine = { n: number; kind: string; text: string }
export type CrewRun = { id: string; type: string; model: string; effort: string; task: string; steps: number; status: 'running' | 'done' | 'failed' | 'background' | 'ended' }
export type Panel = {
  version: string
  crew: number
  crewTotal: number
  roster: { name: string; model: string; effort: string; does: string }[]
  directives: { name: string; on: boolean; why?: string }[]
  // The status line's plugin-presence note ("directives 3/4, missing X"), kept so a reload shows the same.
  directivesNote?: string
  fiveHour?: number
  week?: number
  economy: boolean
  routed: number
  governed: number
  diet: number
  // The one-time machine setup (setup module): not asked, declined, done or failed, and why.
  setup?: { state: string; reason?: string }
  log: PanelLine[]
  runs: CrewRun[]
}

// As stored, per module id (core.ts holds the exact types; persist.ts checks what it reads back).
export type StoredEntry = { added: number; saved: number; acted: number }
export type StoredHealth = { on: boolean; fails: number; streak: number; lastErr?: string; off?: string }

// The leader's texts for this session, as $.state holds them (modules/leader.ts).
export type StoredLeader = { built: boolean; main: string; sub: string; source: Record<'caveman' | 'headroom' | 'ponytail' | 'i-have-adhd', 'installed' | 'bundled'> }

declare module 'claude-code' {
  interface PluginState {
    company: {
      panel: Shaped<Panel>
      // This session's; hooks/persist.ts writes both.
      ledger: Shaped<Partial<Record<string, StoredEntry>>>
      health: Shaped<Partial<Record<string, StoredHealth>>>
      leader: Shaped<StoredLeader>
    }
  }
}
