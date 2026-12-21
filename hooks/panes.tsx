import type { EngineInterface, On, Timer } from 'claude-code'

import { colorFor, colorsOf, projectNow, projectOf } from './project'

// /panes: each split pane's own project color, behind it, in the desktop app.
//
// The app draws one backdrop for the whole window: the primary session's (the
// first pane's). So that session paints it per pane. Every 1.5 s, while /panes
// is on and this session is the primary one, it reads:
//
//   the panes and the sidebar   live from the app's own window tool (ccd_window get_window_layout)
//   the row split, the widths   the app's saved pane store (claude_desktop_config.json)
//   the sidebar's width         the app's saved frame (config.json)
//   each pane's project         its session record's folder, and the last cwd in its transcript
//                               (a session can move folders), by this mod's own project rule
//   the window's size           from Windows (a short PowerShell call), only when something changed
//
// and sends the layout to panes-shader.ts as fractions of the window, with each
// pane's color as a swatch in the still Svg (see there). Windows only: the app's
// files and the window size are read the Windows way. Off until /panes on.

const KEY = 'panes'
const SCENE = 'panes'

/** Pane slots: 4 columns of up to 2 rows. */
const MAX_COLS = 4
const SLOTS = 8
const NO_COLOR = '#000000'
/** A column edge past the right side: that column isn't there. */
const ABSENT = 2
/** The app's chrome at 100% scale, in CSS px: the title bar, and the sidebar when no width is saved. */
const TITLE_CSS = 45
const SIDEBAR_CSS = 232

type Vals = { s: number; t: number; rows: number; split: number; c1: number; c2: number; c3: number }

let vals: Vals = { s: 0.07, t: 0.03, rows: 0, split: 0.5, c1: ABSENT, c2: ABSENT, c3: ABSENT }
let still = stillOf([])
let shown = ''
let busy = false
let timer: Timer | undefined
/** What the window size was read for, when, and the answer: client px and dpi. */
let sizeFor = ''
let sizeAt = 0
let windowPx = { w: 1920, h: 1080, dpi: 96 }
/** The backdrop's viewport as last drawn: a resize changes it and draws again. */
let viewportKey = ''
const sessionFiles = new Map<string, string>()
const transcripts = new Map<string, string>()
/** A transcript's size when last read, and the project its last cwd named. */
const lastSeen = new Map<string, { size: number; project: string | undefined }>()

export async function panesAreOn($: EngineInterface) {
  return (await $.store.get(KEY)) === 'on'
}

/** Whether this machine can run /panes: the app's files and window are read the Windows way. */
export async function panesCanRun($: EngineInterface) {
  return (await $.env.get('LOCALAPPDATA')) !== undefined
}

export async function setPanes($: EngineInterface, isOn: boolean) {
  await $.store.set(KEY, isOn ? 'on' : 'off')
}

/** The backdrop the look carries while /panes is on, else none. */
export async function panesBackdrop($: EngineInterface) {
  return (await panesAreOn($)) && (await panesCanRun($)) ? { scene: SCENE } : undefined
}

/** Starts the 1.5 s refresh while /panes is on, and stops it when it is off. */
export async function startPanes($: EngineInterface) {
  const isOn = (await panesAreOn($)) && (await panesCanRun($))
  if (isOn && timer === undefined) {
    timer = $.clock.every(1500, () => {
      void refresh($)
    })
    await refresh($)
  } else if (!isOn && timer !== undefined) {
    timer.cancel()
    timer = undefined
  }
}

/**
 * The still ground, neutral in both modes, and along the top 2% (under the
 * title bar) one swatch a pane slot in that pane's exact project color, black
 * for none. The shader reads the swatches; with no shader the strip stays hidden.
 */
function stillOf(colors: (string | undefined)[]) {
  const swatches = Array.from({ length: SLOTS }, (_, i) => {
    const c = colors[i] && /^#[0-9a-f]{6}$/i.test(colors[i]!) ? colors[i]! : NO_COLOR
    return `<rect class="s" x="${i * 100}" y="0" width="100" height="2" fill="${c}"/>`
  }).join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SLOTS * 100} 100" preserveAspectRatio="none">` +
    '<style>.g{fill:#121212}@media (prefers-color-scheme: light){.g{fill:#f5f5f5}}</style>' +
    `<rect class="g" x="0" y="0" width="${SLOTS * 100}" height="100"/>${swatches}</svg>`
  )
}

/** The app's data folder: the claude_* folder under %LOCALAPPDATA%\Claude-Data that holds its config. */
async function appDir($: EngineInterface) {
  const local = await $.env.get('LOCALAPPDATA')
  const base = `${local}\\Claude-Data`
  for (const entry of await $.fs.list(base)) {
    if (entry.kind === 'dir' && entry.name.startsWith('claude_') && (await $.fs.exists(`${base}\\${entry.name}\\claude_desktop_config.json`))) {
      return `${base}\\${entry.name}`
    }
  }
  return undefined
}

/** A desktop session's record (its folders and CLI session id), found once by its id. */
async function sessionFile($: EngineInterface, dir: string, id: string) {
  const known = sessionFiles.get(id)
  if (known) {
    return known
  }
  const root = `${dir}\\claude-code-sessions`
  for (const a of await $.fs.list(root)) {
    if (a.kind !== 'dir') continue
    for (const b of await $.fs.list(`${root}\\${a.name}`)) {
      const path = `${root}\\${a.name}\\${b.name}\\${id}.json`
      if (b.kind === 'dir' && (await $.fs.exists(path))) {
        sessionFiles.set(id, path)
        return path
      }
    }
  }
  return undefined
}

/** A session's transcript, found once by its CLI session id. */
async function transcriptOf($: EngineInterface, cli: string) {
  const known = transcripts.get(cli)
  if (known) {
    return known
  }
  const home = await $.env.get('USERPROFILE')
  const root = `${home}\\.claude\\projects`
  for (const dir of await $.fs.list(root)) {
    const path = `${root}\\${dir.name}\\${cli}.jsonl`
    if (dir.kind === 'dir' && (await $.fs.exists(path))) {
      transcripts.set(cli, path)
      return path
    }
  }
  return undefined
}

/**
 * Another session's project as its own copy of this mod sees it: from the last
 * cwd in its transcript (a session can move folders), else the folder the app
 * recorded at its start. Reads the transcript's tail only when it has grown.
 */
async function projectOfSession($: EngineInterface, s: { cliSessionId?: string; cwd?: string; originCwd?: string }) {
  const fallback = projectOf(s.cwd ?? '') ?? projectOf(s.originCwd ?? '')
  const path = s.cliSessionId ? await transcriptOf($, s.cliSessionId) : undefined
  if (!path) {
    return fallback
  }
  const { size } = await $.fs.stat(path)
  const seen = lastSeen.get(path)
  if (seen && seen.size === size) {
    return seen.project ?? fallback
  }
  const length = Math.min(size, 65536)
  const tail = await $.fs.read(path, { offset: size - length, length })
  const cwds = [...tail.matchAll(/"cwd":"((?:[^"\\]|\\.)*)"/g)]
  const last = cwds.length ? (JSON.parse(`"${cwds[cwds.length - 1]![1]}"`) as string) : undefined
  const project = last ? projectOf(last) : undefined
  lastSeen.set(path, { size, project })
  return project ?? fallback
}

type Pane = { col?: number; row?: number; kind?: string; session_id?: string; is_this_session?: boolean }
type Layout = { main_window?: { sidebar_collapsed?: boolean; panes?: Pane[] }; this_session?: { shown_in?: string } }

/** The window's panes and sidebar, and where this session shows, live from the app. */
async function liveLayout($: EngineInterface): Promise<Layout | undefined> {
  const answer = await $.mcp.call('ccd_window', 'get_window_layout', {})
  const blocks = (answer.content ?? []) as { type?: string; text?: string }[]
  const text = blocks.find(b => b.type === 'text')?.text
  return text ? (JSON.parse(text) as Layout) : undefined
}

/** The Claude window's client size in px and its dpi, from Windows. */
async function readWindowSize($: EngineInterface) {
  const script =
    "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class CW{" +
    '[DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);' +
    '[DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out R r);' +
    '[DllImport("user32.dll")]public static extern uint GetDpiForWindow(IntPtr h);' +
    "public struct R{public int L,T,Ri,B;}}';" +
    '[CW]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))|Out-Null;' +
    '$p=Get-Process -Name claude|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1;' +
    '$r=New-Object CW+R;[CW]::GetClientRect($p.MainWindowHandle,[ref]$r)|Out-Null;' +
    '"$($r.Ri) $($r.B) $([CW]::GetDpiForWindow($p.MainWindowHandle))"'
  const { exitCode, stdout } = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script])
  const [w, h, dpi] = stdout.trim().split(/\s+/).map(Number)
  if (exitCode === 0 && w! > 100 && h! > 100 && dpi! > 0) {
    windowPx = { w: w!, h: h!, dpi: dpi! }
  }
}

async function refresh($: EngineInterface) {
  if (busy) return
  busy = true
  try {
    if (!(await panesAreOn($))) return
    const layout = await liveLayout($)
    const window = layout?.main_window
    // Only the primary session's backdrop shows, so the others leave the work to it.
    if (!window?.panes?.length || !layout?.this_session?.shown_in?.startsWith('the main pane')) return
    const dir = await appDir($)
    if (!dir) return

    // Columns of panes, top then bottom.
    const cols: (Pane | undefined)[][] = []
    for (const pane of window.panes) {
      const c = Math.max(0, Math.min(MAX_COLS - 1, pane.col ?? 0))
      const r = Math.max(0, Math.min(1, pane.row ?? 0))
      while (cols.length <= c) cols.push([])
      cols[c]![r] = pane
    }

    // The row split, the column widths and the sidebar's width, as the app last saved them.
    let split = 0.5
    let weights: unknown[] = []
    let sidebarCss = SIDEBAR_CSS
    try {
      const config = JSON.parse(await $.fs.read(`${dir}\\claude_desktop_config.json`))
      const store = config?.preferences?.epitaxyPrefs?.['desktop-frame.paneStore.v1']?.state
      if (typeof store?.rowSplit === 'number') split = store.rowSplit
      if (Array.isArray(store?.colWeightsByMode?.code)) weights = store.colWeightsByMode.code
      const frame = JSON.parse(await $.fs.read(`${dir}\\config.json`))?.bootFrameLayout
      if (typeof frame?.sidebarWidth === 'number') sidebarCss = frame.sidebarWidth
    } catch {
      // keep the defaults
    }
    const w = cols.map((_, i) => (typeof weights[i] === 'number' && (weights[i] as number) > 0 ? (weights[i] as number) : 1))
    const sum = w.reduce((s, x) => s + x, 0)
    const edge = (n: number) => (cols.length > n ? w.slice(0, n).reduce((s, x) => s + x, 0) / sum : ABSENT)

    // The window's size, read again when the viewport, sidebar or panes changed, or after 30 s.
    const sizeKey = `${viewportKey}|${window.sidebar_collapsed}|${cols.length}`
    const now = await $.clock.now()
    if (sizeKey !== sizeFor || now - sizeAt > 30000) {
      sizeFor = sizeKey
      sizeAt = now
      await readWindowSize($).catch(() => undefined)
    }
    const scale = windowPx.dpi / 96
    const sidePx = window.sidebar_collapsed ? 0 : sidebarCss * scale

    // Each pane's color, two swatch slots a column, top then bottom: slot = 2 x column + row.
    const projectColors = await colorsOf($)
    const colors: (string | undefined)[] = []
    for (const col of cols) {
      for (let row = 0; row < 2; row++) {
        const pane = col[row]
        let project: string | undefined
        if (pane?.kind === 'session' && pane.is_this_session) {
          project = await projectNow($)
        } else if (pane?.kind === 'session' && pane.session_id) {
          const path = await sessionFile($, dir, pane.session_id)
          const s = path ? (JSON.parse(await $.fs.read(path)) as { cliSessionId?: string; originCwd?: string; cwd?: string }) : undefined
          project = s ? await projectOfSession($, s) : undefined
        }
        colors.push(project ? colorFor(projectColors, project) : undefined)
      }
    }

    const next: Vals = {
      s: Math.min(0.9, sidePx / windowPx.w),
      t: Math.min(0.5, (TITLE_CSS * scale) / windowPx.h),
      rows: cols.reduce((m, col, i) => m + (col.length > 1 ? 1 << i : 0), 0),
      split,
      c1: edge(1),
      c2: edge(2),
      c3: edge(3),
    }
    const key = JSON.stringify({ next, colors })
    if (key !== shown) {
      shown = key
      vals = next
      still = stillOf(colors)
      $.ui.invalidate('ui.render')
    }
  } catch (error) {
    // To the debug log alone: with no option the line lands in the transcript.
    await $.ui.log(`panes: ${String(error)}`, { to: 'debug' })
  } finally {
    busy = false
  }
}

export function panes(on: On) {
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== $.plugin.name || e.props.scene !== SCENE) {
      return next(e)
    }
    // A resize changes the viewport and draws again: the next refresh reads the window's size again.
    viewportKey = `${e.viewport?.columns}x${e.viewport?.rows}`
    const { Shader, Svg } = $.ui.resolve(e)
    const ground = <Svg source={still} alt="A plain dark ground" />
    if (Shader === undefined) {
      return ground
    }
    return (
      <Shader module="./panes-shader.ts" values={vals}>
        {ground}
      </Shader>
    )
  })
}
