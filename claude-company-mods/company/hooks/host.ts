// Host side of the shared state: the pane atom, the status line and boot.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import { EMPTY_PANEL } from './panel'
import { directiveState, directivesNote } from './directives'
import { ECONOMY_ON, meterLine, nextEconomy, readWindows } from './governor'
import { CREW } from './crew'
import { isDeviceTool, note, type Shared } from './core'
import type { PanelLine } from '../types'

const LABEL: Record<string, string> = { start: 'COMPANY', route: 'ROUTER', governor: 'GOVERNOR', meter: 'METER', diet: 'DIET', crew: 'CREW' }

// Change the tag when Panel's fields change: it declines what an older version stored.
export const panel = atom({ plugin: 'company', key: 'panel' } as const, EMPTY_PANEL, { shape: 'panel-2' })

// The validator lets `read` take only an atom made in its own file, so register.tsx reads through here.
export function readPanel($: EngineInterface) {
  return read($, panel)
}

// The pane's last snapshot outlives a hot reload: take back what boot and the log filled, so a hook
// that runs before boot does not draw a blank pane. Fields this load already filled stay.
export async function restorePanel($: EngineInterface, st: Shared): Promise<void> {
  const p = await read($, panel)
  if (!st.version) st.version = p.version
  if (!st.crew) st.crew = p.crew
  if (!st.dirs.length && p.directives.length) {
    st.dirs = p.directives
    // The stored list is the leader's state, not plugin presence: the note comes from the note stored beside it.
    if (typeof p.directivesNote === 'string') st.directives = p.directivesNote
  }
  // A stored line of the wrong shape is dropped.
  const log = Array.isArray(p.log) ? p.log.filter(isLine) : []
  if (!st.log.length && log.length) {
    st.log = log
    // Lines already posted as chat notices are not posted again.
    st.seq = st.shown = Math.max(...log.map((l) => l.n))
  }
}

function isLine(l: unknown): l is PanelLine {
  const v = l as Partial<PanelLine> | null
  return typeof v === 'object' && v !== null && Number.isFinite(v.n) && typeof v.kind === 'string' && typeof v.text === 'string'
}

export function showStatus($: EngineInterface, st: Shared): void {
  try {
    $.ui.status(
      meterLine({
        economy: st.economy,
        windows: st.windows,
        routed: st.routedTotal,
        governed: st.ledger.governor.acted,
        diet: st.ledger.diet.acted,
      }) + (st.directives ? ` · ${st.directives}` : ''),
    )
  } catch {
    // The line is best-effort.
  }
  // The pane redraws from this snapshot.
  void update($, panel, () => ({
    version: st.version,
    crew: st.crew,
    crewTotal: CREW.length,
    roster: CREW.map((a) => ({ name: a.name, model: a.model, effort: a.effort, does: a.does })),
    directives: st.dirs,
    ...(st.directives ? { directivesNote: st.directives } : {}),
    ...(st.windows.fiveHour !== undefined ? { fiveHour: st.windows.fiveHour } : {}),
    ...(st.windows.week !== undefined ? { week: st.windows.week } : {}),
    economy: st.economy,
    routed: st.routedTotal,
    governed: st.ledger.governor.acted,
    diet: st.ledger.diet.acted,
    log: st.log,
    runs: st.runs,
    setup: { state: st.setup.state, ...(st.setup.reason !== undefined ? { reason: st.setup.reason } : {}) },
  })).catch(() => {})
  // No pane on screen (a cloud session seen from an app): post each new action as a chat
  // notice. The model never reads notices, so they cost no tokens.
  const fresh = st.log.filter((l) => l.n > st.shown)
  st.shown = st.seq
  if (!st.paneShown) {
    for (const l of fresh) {
      void $.session
        .append({ message: { type: 'system', content: [{ type: 'text', text: `company · ${LABEL[l.kind] ?? l.kind.toUpperCase()} · ${l.text}` }] } })
        .catch(() => {})
    }
  }
}

// Everything a session needs, run at start and again by /company in a live session.
// The limits are the meter module's: it reads them at session.start.
// The crew is the router module's: it registers it first.
export async function boot($: EngineInterface, st: Shared): Promise<void> {
  let enabled: unknown
  let loaded: string[] = []
  try {
    enabled = await $.settings.read({ key: 'enabledPlugins' })
  } catch {
    // Unknown: the command list below may still tell.
  }
  try {
    loaded = (await $.command.list()).map((c) => c.plugin ?? (c.name.includes(':') ? (c.name.split(':')[0] ?? '') : '')).filter(Boolean)
  } catch {
    // Unknown: settings alone decide.
  }
  // Both reads failed: no note rather than a false "0/4".
  if (enabled !== undefined || loaded.length) {
    st.directives = directivesNote(enabled, loaded)
  }
  st.dirs = directiveState(st)
  try {
    const v = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as { version?: string }
    if (typeof v.version === 'string') st.version = v.version
  } catch {
    // The version is only shown.
  }
  note(st, 'start', `company ${st.version} on: leader, router, governor, meter, diet, crew ${st.crew}/${CREW.length}, ${st.directives}`)
  showStatus($, st)
}

// Where the session runs. Off the person's machine: a cloud session (CLAUDE_CODE_REMOTE), an SSH
// login (SSH_CONNECTION) or the hosted server (isHosted). A device: a tool of the person's computer
// or browser in the tool pool (an app that only draws the session is no device). A read that fails
// says nothing. The router's tool.list hook sees a device that joins later.
// shortcut: a VM with none of these marks reads as on the machine; add its mark when the engine gives one.
export async function readPlace($: EngineInterface, st: Shared): Promise<void> {
  try {
    if (/^(1|true)$/i.test((await $.env.get('CLAUDE_CODE_REMOTE')) ?? '')) st.offMachine = true
  } catch {}
  try {
    if (await $.env.get('SSH_CONNECTION')) st.offMachine = true
  } catch {}
  try {
    if ((await $.session.info()).isHosted) st.offMachine = true
  } catch {}
  try {
    if ((await $.tool.list()).some((t) => isDeviceTool(t.name))) st.deviceAttached = true
  } catch {}
}

// Apply one reading of the rate-limit windows. Best-effort: never throws.
export async function applyLimits($: EngineInterface, st: Shared, limits: unknown): Promise<void> {
  try {
    // A reading without a window keeps the last known value of that window.
    // readWindows checks each field; a non-list throws into the catch below.
    const w = { ...st.windows, ...readWindows(limits as Parameters<typeof readWindows>[0]) }
    const was = st.economy
    st.windows = w
    st.economy = nextEconomy(was, w)
    if (st.economy !== was) {
      note(st, 'meter', st.economy ? `economy ON at 5h ${Math.round(w.fiveHour ?? 0)}% · week ${Math.round(w.week ?? 0)}%` : 'economy off')
      try {
        if (st.economy) {
          const five = w.fiveHour ?? 0
          $.ui.toast(
            five >= ECONOMY_ON
              ? `Economy mode on: five-hour window at ${Math.round(five)}%`
              : `Economy mode on: weekly window at ${Math.round(w.week ?? 0)}%`,
          )
        } else {
          $.ui.toast(
            `Economy mode off: five-hour window at ${Math.round(w.fiveHour ?? 0)}%, weekly at ${Math.round(w.week ?? 0)}%`,
          )
        }
      } catch {
        // A toast failing changes nothing.
      }
    }
    try {
      if (st.economy && !was) st.economySince = Number(await $.clock.now())
      if (!st.economy) st.economySince = undefined
    } catch {
      // The start time is only shown.
    }
  } catch {
    // Leave the previous values.
  }
  showStatus($, st)
}
