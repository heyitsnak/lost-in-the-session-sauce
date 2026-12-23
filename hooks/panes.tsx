import type { EngineInterface, On, Timer } from 'claude-code'

import { colorFor, colorsOf, lendColor, mapOf, projectNow, projectOf, returnColor, swatch } from './project'
import { KINDS, type Sky, skyNow } from './weather'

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
//   a project page's project    the one /panes project <name> linked it to: the page has no session and
//                               no folder, and the app gives its id (in the pane store) but not its name
//   the window's size           from Windows (a short PowerShell call), only when something changed
//
// and sends the layout to panes-shader.ts as fractions of the window, with each
// pane's color as a swatch in the still Svg (see there), and the weather over them all
// as one more (weather.ts). Windows only: the app's
// files and the window size are read the Windows way. Off until /panes on.

const KEY = 'panes'
const SCENE = 'panes'
/** {project page id: project}, as /panes project <name> linked them. */
const PAGES = 'projectPages'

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
let still = stillOf([], { kind: 'none', amount: 0, wind: 0 })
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
/** A transcript's size when last read, and the last cwd in it. */
const lastSeen = new Map<string, { size: number; cwd: string | undefined }>()
/** Each pane's project as last read, by session id: what it keeps while its files can't be read. */
const lastProject = new Map<string, string | undefined>()
/** The app's data folder, once one is known to hold a session of this window. */
let knownDir: string | undefined
/** The pane store as last read whole, and its folder: what a refresh keeps while the file can't be read. */
let lastStore: { dir: string; store: PaneStore | undefined } | undefined
/** How long /panes project waits for the app's window tool, in ms. */
const LAYOUT_WAIT = 3000

export async function panesAreOn($: EngineInterface) {
  return (await $.store.get(KEY)) === 'on'
}

/** Whether this session can run /panes: it shows in the desktop app, on Windows (its files and window are read that way). */
export async function panesCanRun($: EngineInterface) {
  return (await $.env.get('LOCALAPPDATA')) !== undefined && (await $.session.surfaces()).includes('desktop')
}

export async function setPanes($: EngineInterface, isOn: boolean) {
  await $.store.set(KEY, isOn ? 'on' : 'off')
}

/** The backdrop the look carries while /panes is on, else none. */
export async function panesBackdrop($: EngineInterface) {
  return (await panesAreOn($)) && (await panesCanRun($)) ? { scene: SCENE } : undefined
}

/**
 * Starts the 1.5 s refresh while /panes is on, and stops it when it is off.
 * The first refresh is not awaited: a session's start and its prompts never wait for it.
 */
export async function startPanes($: EngineInterface) {
  const isOn = (await panesAreOn($)) && (await panesCanRun($))
  if (isOn && timer === undefined) {
    timer = $.clock.every(1500, () => {
      void refresh($)
    })
    void refresh($)
  } else if (!isOn && timer !== undefined) {
    timer.cancel()
    timer = undefined
  }
}

/**
 * The still ground, neutral in both modes, and along the top 2% (under the
 * title bar) one swatch a pane slot in that pane's exact project color, black
 * for none. One more swatch after them is the weather: its kind, amount and wind as
 * red, green and blue. The shader reads the swatches; with no shader the strip stays hidden.
 */
function stillOf(colors: (string | undefined)[], sky: Sky) {
  const byte = (part: number) => Math.round(part * 255).toString(16).padStart(2, '0')
  const weather = `#${byte(KINDS.indexOf(sky.kind) / (KINDS.length - 1))}${byte(sky.amount)}${byte((sky.wind + 1) / 2)}`
  const wide = (SLOTS + 1) * 100
  const swatches = Array.from({ length: SLOTS }, (_, i) => {
    const c = colors[i] && /^#[0-9a-f]{6}$/i.test(colors[i]!) ? colors[i]! : NO_COLOR
    return `<rect class="s" x="${i * 100}" y="0" width="100" height="2" fill="${c}"/>`
  }).join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} 100" preserveAspectRatio="none">` +
    '<style>.g{fill:#121212}@media (prefers-color-scheme: light){.g{fill:#f5f5f5}}</style>' +
    `<rect class="g" x="0" y="0" width="${wide}" height="100"/>${swatches}<rect class="w" x="${SLOTS * 100}" y="0" width="100" height="2" fill="${weather}"/></svg>`
  )
}

/**
 * The folders that may hold the app's data, those with its config in them: the
 * claude_* ones under %LOCALAPPDATA%\Claude-Data, and %APPDATA%\Claude.
 */
export async function appDirs($: EngineInterface) {
  const base = `${await $.env.get('LOCALAPPDATA')}\\Claude-Data`
  const entries = await $.fs.list(base).catch(() => [])
  const dirs = entries.filter(e => e.kind === 'dir' && e.name.startsWith('claude_')).map(e => `${base}\\${e.name}`)
  const roaming = await $.env.get('APPDATA')
  if (roaming) {
    dirs.push(`${roaming}\\Claude`)
  }
  const found: string[] = []
  for (const dir of dirs) {
    if (await $.fs.exists(`${dir}\\claude_desktop_config.json`).catch(() => false)) {
      found.push(dir)
    }
  }
  return found
}

/**
 * The running app's data folder: the one with a record of a session in this
 * window. With no session to go by (one session beside project pages may come
 * without an id), the one whose config the app wrote last.
 */
async function appDir($: EngineInterface, ids: string[]) {
  if (knownDir) {
    return knownDir
  }
  const dirs = await appDirs($)
  for (const dir of dirs) {
    for (const id of ids) {
      if (await sessionFile($, dir, id).catch(() => undefined)) {
        knownDir = dir
        return dir
      }
    }
  }
  let newest: { dir: string; at: number } | undefined
  for (const dir of dirs) {
    const at = await $.fs.stat(`${dir}\\claude_desktop_config.json`).then(s => s.mtimeMs, () => 0)
    if (newest === undefined || at > newest.at) {
      newest = { dir, at }
    }
  }
  return newest?.dir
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
  for (const dir of await $.fs.list(root).catch(() => [])) {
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
 * recorded at its start. A last cwd outside any project means no project.
 * Reads the transcript's tail only when its size has changed.
 */
async function projectOfSession($: EngineInterface, s: { cliSessionId?: string; cwd?: string; originCwd?: string }) {
  const fallback = projectOf(s.cwd ?? '') ?? projectOf(s.originCwd ?? '')
  const path = s.cliSessionId ? await transcriptOf($, s.cliSessionId) : undefined
  if (!path) {
    return fallback
  }
  const { size } = await $.fs.stat(path)
  let seen = lastSeen.get(path)
  if (seen?.size !== size) {
    const length = Math.min(size, 65536)
    const tail = await $.fs.read(path, { offset: size - length, length })
    const last = [...tail.matchAll(/"cwd":"((?:[^"\\]|\\.)*)"/g)].pop()
    seen = { size, cwd: last ? (JSON.parse(`"${last[1]}"`) as string) : seen?.cwd }
    lastSeen.set(path, seen)
  }
  return seen.cwd === undefined ? fallback : projectOf(seen.cwd)
}

/**
 * The project of another session's pane. When its files can't be read (moved,
 * deleted, half written) it keeps its last one, and they are looked for again
 * at the next refresh, so one pane never holds up the others.
 */
async function projectOfPane($: EngineInterface, dir: string, id: string) {
  let cli: string | undefined
  try {
    const path = await sessionFile($, dir, id)
    const s = path ? (JSON.parse(await $.fs.read(path)) as { cliSessionId?: string; originCwd?: string; cwd?: string }) : undefined
    cli = s?.cliSessionId
    const project = s ? await projectOfSession($, s) : undefined
    lastProject.set(id, project)
    return project
  } catch (error) {
    sessionFiles.delete(id)
    if (cli) {
      transcripts.delete(cli)
    }
    await $.ui.log(`panes: ${id}: ${String(error)}`, { to: 'debug' })
    return lastProject.get(id)
  }
}

type Pane = { col?: number; row?: number; kind?: string; session_id?: string; is_this_session?: boolean }
type Layout = { main_window?: { sidebar_collapsed?: boolean; panes?: Pane[] }; this_session?: { shown_in?: string } }

type PaneStore = {
  rowSplit?: number
  colWeightsByMode?: { code?: unknown[] }
  extraPanesByMode?: { code?: { ref?: { kind?: string; id?: string }; pos?: { col?: number; row?: number } }[] }
}

/** The app's saved split view: the row split, the column widths, and what every pane after the first holds. */
async function paneStore($: EngineInterface, dir: string): Promise<PaneStore | undefined> {
  const config = JSON.parse(await $.fs.read(`${dir}\\claude_desktop_config.json`))
  return config?.preferences?.epitaxyPrefs?.['desktop-frame.paneStore.v1']?.state
}

/**
 * The project page id in each of the window's panes, in their order; undefined
 * for any other pane, and for a page the app has not saved yet. A pane is matched
 * by its place, since the live layout and the store can list panes in different
 * orders. One with no match there goes by the store's order, which leaves out the
 * first pane. No id is given to two panes.
 */
function pageIds(store: PaneStore | undefined, panes: readonly Pane[]) {
  const saved = store?.extraPanesByMode?.code ?? []
  const used = new Set<unknown>()
  const ids: (string | undefined)[] = panes.map(() => undefined)
  const take = (i: number, entry: (typeof saved)[number] | undefined) => {
    const id = entry?.ref?.kind === 'epitaxy-project' ? entry.ref.id : undefined
    if (id !== undefined && !used.has(id)) {
      used.add(id)
      ids[i] = id
    }
  }
  panes.forEach((pane, i) => {
    if (pane.kind === 'project') {
      take(i, saved.find(e => e.pos !== undefined && e.pos.col === (pane.col ?? 0) && (e.pos.row ?? 0) === (pane.row ?? 0)))
    }
  })
  panes.forEach((pane, i) => {
    if (pane.kind === 'project' && ids[i] === undefined) {
      take(i, saved[i - 1])
    }
  })
  return ids
}

/**
 * Links the project page open in split view to a project, so its pane takes that
 * project's color ("none" unlinks it). With several open it takes the one not
 * linked yet. A name no project here has is a new project: it takes the next
 * free color, and gives it back when its last page is unlinked before a session
 * of that project has opened. Answers with what it did, and changes nothing while
 * the app's answer or its saved panes are not complete.
 */
export async function linkPage($: EngineInterface, name: string) {
  const layout = await Promise.race([liveLayout($), $.clock.sleep(LAYOUT_WAIT).then(() => 'late' as const)])
  if (layout === 'late') {
    return 'The desktop app did not answer, so nothing changed. Run this again in a moment.'
  }
  const panes = layout?.main_window?.panes ?? []
  const dir = await appDir($, panes.flatMap(p => (p.session_id ? [p.session_id] : [])))
  const store = dir ? await paneStore($, dir).catch(() => undefined) : undefined
  const ids = pageIds(store, panes)
  // The store leaves out the first pane, so a page there never gets an id.
  const beside = panes.flatMap((p, i) => (p.kind === 'project' && (i > 0 || ids[i] !== undefined) ? [ids[i]] : []))
  if (beside.length === 0) {
    return 'No project page is open beside a session. Open one in split view beside a session, then run this again.'
  }
  const open = beside.filter(id => id !== undefined)
  if (open.length < beside.length) {
    return 'The app has not saved its open panes yet, so nothing changed. Run this again in a moment.'
  }
  const pages = await mapOf($, PAGES)
  const fresh = open.filter(id => !pages[id])
  const id = open.length === 1 ? open[0]! : fresh.length === 1 && name !== 'none' ? fresh[0]! : undefined
  if (id === undefined) {
    return 'Several project pages are open. Leave only the one you mean open, then run this again.'
  }
  const was = pages[id]
  const { [id]: _, ...rest } = pages
  const isLast = was !== undefined && was !== name && !Object.values(rest).includes(was)
  if (name === 'none') {
    await $.store.set(PAGES, rest)
    if (isLast) {
      await returnColor($, was)
    }
    return 'The open project page is linked to no project now, so its pane is neutral.'
  }
  await $.store.set(PAGES, { ...rest, [id]: name })
  if (isLast) {
    await returnColor($, was)
  }
  const lent = await lendColor($, name)
  if (lent !== undefined) {
    return `The open project page is ${name} now, a new project here: ${swatch(lent)}. For a project you have, use its folder's name.`
  }
  return `The open project page is ${name} now, and its pane takes that color.`
}

/** The window's panes and sidebar, and where this session shows, live from the app. */
async function liveLayout($: EngineInterface): Promise<Layout | undefined> {
  const answer = await $.mcp.call('ccd_window', 'get_window_layout', {})
  const blocks = (answer.content ?? []) as { type?: string; text?: string }[]
  const text = blocks.find(b => b.type === 'text')?.text
  return text ? (JSON.parse(text) as Layout) : undefined
}

/**
 * Prints the app window's client width, height and dpi. A process named
 * `claude` can also be a CLI in a console, or a second copy of the app, so it
 * looks for the app's own kind of window (Chrome_WidgetWin_*) among the
 * processes this session runs under, and among every claude.exe only when
 * there is none. Of several it takes the largest: a pop-out is usually smaller.
 * It runs in Windows PowerShell 5.1, whose C# is version 5.
 */
const WINDOW_SIZE_SCRIPT =
  "Add-Type -TypeDefinition 'using System;using System.Text;using System.Runtime.InteropServices;public static class CW{" +
  'delegate bool Each(IntPtr h,IntPtr l);public struct R{public int L,T,Ri,B;}' +
  '[DllImport("user32.dll")]static extern bool EnumWindows(Each f,IntPtr l);' +
  '[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);' +
  '[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);' +
  '[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr h,StringBuilder s,int n);' +
  '[DllImport("user32.dll")]static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);' +
  '[DllImport("user32.dll")]static extern bool GetClientRect(IntPtr h,out R r);' +
  '[DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr h);' +
  'public static string Size(int[] pids){SetThreadDpiAwarenessContext(new IntPtr(-4));string best="";long most=0;' +
  'EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);' +
  'if(!IsWindowVisible(h)||Array.IndexOf(pids,(int)p)<0)return true;' +
  'var c=new StringBuilder(64);GetClassName(h,c,64);if(!c.ToString().StartsWith("Chrome_WidgetWin_"))return true;' +
  'R r;GetClientRect(h,out r);long area=(long)r.Ri*r.B;' +
  'if(area>most){most=area;best=r.Ri+" "+r.B+" "+GetDpiForWindow(h);}return true;},IntPtr.Zero);return best;}' +
  "}';" +
  '$all=@{};Get-CimInstance Win32_Process|ForEach-Object{$all[[int]$_.ProcessId]=$_};' +
  '$up=@();$p=$all[$PID];while($p -and $up.Count -lt 32){$up+=[int]$p.ProcessId;$p=$all[[int]$p.ParentProcessId]};' +
  '$size=[CW]::Size([int[]]$up);' +
  "if(!$size){$size=[CW]::Size([int[]]@($all.Values|Where-Object{$_.Name -eq 'claude.exe'}|ForEach-Object{[int]$_.ProcessId}))};" +
  '$size'

/** The app window's client size in px and its dpi, from Windows. */
async function readWindowSize($: EngineInterface) {
  const { exitCode, stdout } = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOW_SIZE_SCRIPT])
  const [w, h, dpi] = stdout.trim().split(/\s+/).map(Number)
  if (exitCode === 0 && w! > 100 && h! > 100 && dpi! > 0) {
    windowPx = { w: w!, h: h!, dpi: dpi! }
  }
}

/** Draws the backdrop again when its layout, a color or the weather has changed. */
function paint($: EngineInterface, next: Vals, colors: (string | undefined)[], sky: Sky) {
  const key = JSON.stringify({ next, colors, sky })
  if (key !== shown) {
    shown = key
    vals = next
    still = stillOf(colors, sky)
    $.ui.invalidate('ui.render')
  }
}

async function refresh($: EngineInterface) {
  if (busy) return
  busy = true
  try {
    if (!(await panesAreOn($))) return
    const layout = await liveLayout($)
    const window = layout?.main_window
    const shownIn = layout?.this_session?.shown_in
    if (!shownIn) return
    if (!shownIn.startsWith('the main pane')) {
      // In a pop-out window the backdrop is this session's own: one pane, no sidebar.
      // In a split pane it doesn't show, and the primary session paints this pane.
      const project = await projectNow($)
      const color = project ? colorFor(await colorsOf($), project) : undefined
      paint($, { s: 0, t: 0, rows: 0, split: 0.5, c1: ABSENT, c2: ABSENT, c3: ABSENT }, [color], await skyNow($))
      return
    }
    if (!window?.panes?.length) return
    const dir = await appDir($, window.panes.flatMap(p => (p.session_id ? [p.session_id] : [])))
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
      lastStore = { dir, store: await paneStore($, dir) }
    } catch {
      // The app may be writing it: keep what it held.
    }
    const store = lastStore?.dir === dir ? lastStore.store : undefined
    if (typeof store?.rowSplit === 'number') split = store.rowSplit
    const saved = store?.colWeightsByMode?.code
    if (Array.isArray(saved)) weights = saved
    try {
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
    const pages = await mapOf($, PAGES)
    const ids = pageIds(store, window.panes)
    const colors: (string | undefined)[] = []
    for (const col of cols) {
      for (let row = 0; row < 2; row++) {
        const pane = col[row]
        let project: string | undefined
        if (pane?.kind === 'session' && pane.is_this_session) {
          project = await projectNow($)
        } else if (pane?.kind === 'session' && pane.session_id) {
          project = await projectOfPane($, dir, pane.session_id)
        } else if (pane?.kind === 'project') {
          project = pages[ids[window.panes.indexOf(pane)] ?? '']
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
    paint($, next, colors, await skyNow($))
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
