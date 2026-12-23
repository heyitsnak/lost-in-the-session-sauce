import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { eggFor } from '../hooks/pet/species'

const PLUGIN = 'lost-in-the-session-sauce'
const TOOL = 'mcp__lost-in-the-session-sauce__set_project_color'
const GREEN = '#78B159' // the palette's first color: a new project's

// The world beneath the mod: a session in C:\GitHub\harbor, a store holding
// `entries`, and an app that records every theme set, and 'clear' for a clear.
function harbor(on: On, cwd = 'C:\\GitHub\\harbor\\src', entries: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  const themes: unknown[] = []
  mock.store(on, entries)
  mock.env(on, env)
  mock.clock(on, { now: Date.UTC(2026, 10, 24, 18, 0, 0) })
  on('fs.read', () => ({ value: '{ "name": "lost-in-the-session-sauce", "version": "9.9.9" }' }) as any)
  on('session.cwd', () => ({ value: cwd }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', () => ({ value: { name: TOOL } }) as any)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as any)
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('theme.clear', () => {
    themes.push('clear')
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('tool.call', () => ({ result: {} }) as any)
  return themes
}

// What a slash command printed.
async function run($: any, command: string, args = '') {
  const ran = await $.command.run({ command, args })
  return String(ran?.text)
}

test('a project session sets its look in its color, with no backdrop until /panes on', async ($, on) => {
  const themes = harbor(on)

  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })
  expect(themes).toHaveLength(1)
  const look = themes[0] as any
  expect(look.backdrop).toBeUndefined()
  // Tool cards, message tint and a right-edge strip in the project color, and its own sound.
  expect(look.style.ToolUse.borderColor).toBe(`${GREEN}80`)
  expect(look.style.UserMessage.shadow).toEqual({ x: 4, y: 0, blur: 0, color: GREEN })
  expect(look.colors.label).toBe('HARBOR')
  expect(look.colors.inputs.dark['bg-user-message']).toBeDefined()
  expect(look.sound.cues.done.layers[0].notes).toHaveLength(3)
})

test('the tool sets a color and the look again in it, and refuses a color that is not one', async ($, on) => {
  const themes = harbor(on)
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  await $.tool.call({ tool: TOOL, color: '#F4900C' } as any)
  expect((themes.at(-1) as any).style.ToolUse.borderColor).toBe('#F4900C80')

  const refused: any = await $.tool.call({ tool: TOOL, color: 'plaid' } as any)
  expect(JSON.stringify(refused)).toContain('is not a #RRGGBB color')
  expect(themes).toHaveLength(2)
})

test('the band names the project on every surface', async ($, on) => {
  harbor(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface, component: 'AbovePrompt', props: { hasSurvey: false } } as any)
    const svg = await ui.find({ type: 'Svg' })
    const text = await ui.find({ type: 'Text', text: /HARBOR/ })
    expect(surface === 'terminal' ? text?.text : String(svg?.props.alt)).toContain('HARBOR')
    await ui.unmount()
  }
})

test('/next-color takes the next free color in line, then shares when none is free', async ($, on) => {
  harbor(on, 'C:\\GitHub\\harbor', { colors: { harbor: '#78B159', dock: '#F4900C' } })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  // green -> orange is dock's, so blue.
  expect(await run($, 'next-color')).toContain('🔵 blue #55ACEE')
  expect(await run($, 'project-color')).toContain('harbor: 🔵 blue #55ACEE')
})

const FIRST_20 = ['#78B159', '#F4900C', '#55ACEE', '#AA8ED6', '#FDCB58', '#DD2E44', '#C1694F', '#E6E7E8', '#2DD4BF', '#F472B6',
  '#A8A33B', '#8C9EFF', '#FF6B6B', '#FDBA74', '#FEF08A', '#A3E635', '#3B82F6', '#E879F9', '#D2B48C', '#94A3B8']
const NEXT_10 = ['#06B6D4', '#8B5CF6', '#86EFAC', '#EA580C', '#FACC15', '#FDA4AF', '#DB2777', '#22C55E', '#B7791F', '#A5F3FC']
const held = (palette: string[]) => Object.fromEntries(palette.map((c, i) => [i === 0 ? 'harbor' : `p${i}`, c]))

test('/next-color walks on past the first twenty to the new colors', async ($, on) => {
  harbor(on, 'C:\\GitHub\\harbor', { colors: held(FIRST_20) })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  const said = await run($, 'next-color')
  expect(said).toContain('🟢 green #78B159 → 💙 cyan #06B6D4')
  expect(said).not.toContain('shares')
})

test('/next-color with the palette used up takes the next one and says who shares it', async ($, on) => {
  harbor(on, 'C:\\GitHub\\harbor', { colors: held([...FIRST_20, ...NEXT_10]) })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  const said = await run($, 'next-color')
  expect(said).toContain('🟠 orange')
  expect(said).toContain('shares with p1')
})

test('a new project takes the first new color once the first twenty are held', async ($, on) => {
  harbor(on, 'C:\\GitHub\\quay', { colors: held(FIRST_20) })
  await $.session.start({ cwd: 'C:\\GitHub\\quay', surface: 'desktop', isInteractive: true })

  expect(await run($, 'sauce')).toContain('Color:   💙 cyan #06B6D4')
})

test('/project-color sets a color by name and refuses one it does not know', async ($, on) => {
  harbor(on, 'C:\\GitHub\\harbor', { colors: { harbor: '#78B159' } })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  expect(await run($, 'project-color', 'teal')).toContain('→ 🩵 teal #2DD4BF')
  expect(await run($, 'project-color', 'plaid')).toContain('is not a palette name')
  expect(await run($, 'sauce')).toContain('Color:   🩵 teal #2DD4BF')
})

test('outside a project: no color to change, and the look is gray', async ($, on) => {
  const themes = harbor(on, 'C:\\Users\\someone\\scratch')
  await $.session.start({ cwd: 'C:\\Users\\someone\\scratch', surface: 'desktop', isInteractive: true })

  expect(await run($, 'next-color')).toContain('not in a project')
  expect((themes.at(-1) as any).colors.label).toBe('NO PROJECT')
})

test('/refresh-color sets the look again and says which code runs and whether the folder is watched', async ($, on) => {
  const themes = harbor(on, 'C:\\GitHub\\harbor')
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })
  expect(themes).toHaveLength(1)

  const said = await run($, 'refresh-color')
  expect(themes).toHaveLength(2) // the same look, set again
  expect(said).toContain('Look set again')
  expect(said).toContain('this session runs 9.9.9')
  expect(said).toContain('not watched')
})

test('/refresh-color in a watched session says a save reloads by itself', async ($, on) => {
  harbor(on, 'C:\\GitHub\\harbor', {}, { CLAUDE_CODE_PLUGIN_DIR_WATCH: '1' })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  expect(await run($, 'refresh-color')).toContain('The mod folder is watched')
})

test("the rail runs down Claude's replies and tool rows, never your messages", async ($, on) => {
  harbor(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e) as any
    return <Text>row</Text>
  })

  // ToolGroup is railed too, but can't be mounted without the engine's own tool calls.
  for (const component of ['AssistantMessage', 'ToolUse', 'ToolResult', 'CommandOutput'] as const) {
    const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component, props: {} } as any)
    const kids = (await ui.find({ type: 'Box' }))?.children as any[]
    expect(kids?.[0]?.props?.backgroundColor, component).toBe(GREEN)
    await ui.unmount()
  }

  const mine = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'UserMessage', props: {} } as any)
  expect(await mine.find({ type: 'Box' })).toBeUndefined()
  expect((await mine.find({ type: 'Text' }))?.text).toBe('row')
  await mine.unmount()
})

test('the egg beside the prompt sits below where the pane has room, else floats above the band', async ($, on) => {
  harbor(on)
  const mount = (props: object) =>
    $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'BesidePrompt', props: { floatRows: 14, isWorking: false, ...props } } as any)
  // The engine wraps each cell in Boxes of its own, with no props: skip those.
  const boxes = async (ui: any) => ((await ui.findAll({ type: 'Box' })) as any[]).filter(b => Object.keys(b.props ?? {}).length)

  // A wide pane: the sprite in the row under the prompt, nothing floating.
  const wide = await mount({ maxColumns: 56, floatColumns: 106 })
  // Only the bubble floats, above the band.
  expect((await boxes(wide)).map(b => b.props.anchor)).toEqual(['above'])
  expect((await wide.find({ type: 'Client' }))?.props).toMatchObject({ module: 'hooks/pet/sprite.tsx', width: 10, height: 6 })
  const rows = (await wide.findAll({ type: 'Text', in: 'critter' })) as any[]
  expect(rows).toHaveLength(6)
  expect(rows[1]?.text).toContain(',--.')
  expect(rows[1]?.props?.color).toBe(GREEN)
  await wide.unmount()

  // A narrow split pane: no room in the row, so a zero-width cell floats the egg above.
  const narrow = await mount({ maxColumns: 0, floatColumns: 106 })
  const [cell, float] = await boxes(narrow)
  expect(cell?.props?.width).toBe(0)
  expect(float?.props).toMatchObject({ position: 'absolute', anchor: 'above', right: 0 })
  expect(await narrow.find({ type: 'Client' })).toBeDefined()
  await narrow.unmount()

  // No room either way: nothing of the mod's.
  const none = await mount({ maxColumns: 0, floatColumns: 4 })
  expect(await boxes(none)).toHaveLength(0)
  await none.unmount()
})

test("each project's egg keeps one set of markings, and projects differ", async () => {
  expect(eggFor('HARBOR')).toEqual(eggFor('HARBOR'))
  for (const name of ['HARBOR', 'LIGHTHOUSE', 'QUAYSIDE']) {
    const egg = eggFor(name)
    expect(egg).toHaveLength(5)
    expect(egg.every(row => row.length === 10)).toBe(true)
    expect(egg[0]).toBe('   ,--.   ')
  }
  const looks = new Set(['HARBOR', 'LIGHTHOUSE', 'QUAYSIDE', 'NIMBUS', 'ATLAS'].map(n => eggFor(n).join('\n')))
  expect(looks.size).toBe(5)
})

test('/look off clears the look; /look on sets it again', async ($, on) => {
  const themes = harbor(on, 'C:\\GitHub\\harbor')
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  expect(await run($, 'look', 'off')).toContain('harbor: look off')
  expect(themes.at(-1)).toBe('clear')
  expect(await run($, 'sauce')).toContain('Look:    off')

  await run($, 'look', 'on')
  expect((themes.at(-1) as any).style).toBeDefined()
})

test('a session with the look off at start clears nothing', async ($, on) => {
  const themes = harbor(on, 'C:\\GitHub\\harbor', { looksOff: { harbor: 'off' } })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })

  expect(themes).toEqual([]) // another mod's theme stands
})

test('a new color sets the look again in it, and each project has its own chord', async ($, on) => {
  const themes = harbor(on, 'C:\\GitHub\\harbor', { colors: { harbor: '#78B159' } })
  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })
  const green = (themes.at(-1) as any).sound.cues.done.layers[0].notes

  await run($, 'project-color', 'orange')
  const look = themes.at(-1) as any
  expect(look.style.ToolUse.borderColor).toBe('#F4900C80')
  expect(look.sound.cues.done.layers[0].notes).not.toEqual(green)
})

// A project page's chat: a cloud session in a folder that names no project.
const CLOUD = { CLAUDE_CODE_REMOTE: 'true' }
const CHAT = { cwd: '/home/user', surface: 'desktop', isInteractive: true } as const

function projectChat(on: On, answer: unknown, tools = ['Projects']) {
  const asked: unknown[] = []
  on('session.repo', () => ({ value: null }))
  on('session.id', () => ({ value: 'chat-1' }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as any)
  on('tool.list', () => ({ value: tools.map(name => ({ name })) }) as any)
  on('tool.call', { tool: 'Projects' }, (_, e) => {
    asked.push((e as any).method)
    return answer as any
  })
  const themes = harbor(on, '/home/user', {}, CLOUD) as any[] // last: it answers every other tool call
  return { themes, asked }
}

// The chat's name is looked up on the side: a few commands later it is there.
async function settle($: any) {
  for (let i = 0; i < 5; i += 1) await run($, 'sauce')
}

test('a project page\'s chat takes its project\'s name and color: the band, the rail and the messages', async ($, on) => {
  const { themes, asked } = projectChat(on, { result: { method: 'project_info', name: 'Shop Floor', instructions: 'secret' } })
  await $.session.start(CHAT)
  await settle($)
  expect(await run($, 'sauce')).toContain('Project: shop floor')
  const look = themes.at(-1)
  expect(look.colors.label).toBe('SHOP FLOOR')
  const color = look.style.UserMessage.shadow.color
  expect(color).not.toBe('#6B7280')

  const band = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false } } as any)
  const svg = await band.find({ type: 'Svg' })
  expect(String(svg?.props.source)).toContain('SHOP FLOOR')
  expect(String(svg?.props.source)).toContain(color)
  await band.unmount()

  await $.prompt.submit({ text: 'hello' } as any)
  await settle($)
  expect(asked).toEqual(['project_info']) // asked once
})

test('a chat whose project is not found says why, and takes a name by hand', async ($, on) => {
  const { themes, asked } = projectChat(on, {}, ['Read'])
  await $.session.start(CHAT)
  await settle($)
  expect(asked).toEqual([])
  expect(await run($, 'sauce')).toContain('Project: none (this chat has no Projects tool')
  expect(await run($, 'sauce', 'project Shop  Floor')).toContain('Project: shop floor\n')
  expect(themes.at(-1).colors.label).toBe('SHOP FLOOR')
  expect(await run($, 'sauce', 'project none')).toContain('Project: none')
})

test('a refused Projects tool leaves the chat as it was', async ($, on) => {
  projectChat(on, { deny: 'no' })
  await $.session.start(CHAT)
  await settle($)
  expect(await run($, 'sauce')).toContain('Project: none (the Projects tool gave no name')
})

test('a session on this machine never asks the Projects tool', async ($, on) => {
  const asked: unknown[] = []
  on('session.repo', () => ({ value: null }))
  on('tool.list', () => ({ value: [{ name: 'Projects' }] }) as any)
  on('tool.call', { tool: 'Projects' }, () => {
    asked.push(1)
    return { result: { name: 'x' } } as any
  })
  harbor(on, 'C:\\Temp')
  await $.session.start({ cwd: 'C:\\Temp', surface: 'desktop', isInteractive: true })
  await settle($)
  expect(asked).toEqual([])
  expect(await run($, 'sauce')).toContain('Project: none\n')
})

test('a build that refuses the look still starts the session', async ($, on) => {
  mock.store(on, {})
  mock.env(on, {})
  mock.clock(on, { now: Date.UTC(2026, 10, 24, 18, 0, 0) })
  on('fs.read', () => ({ value: '{ "version": "9.9.9" }' }) as any)
  on('session.cwd', () => ({ value: 'C:\\GitHub\\harbor' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', () => ({ value: { name: TOOL } }) as any)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as any)
  on('theme.set', () => {
    throw new Error('style is not a theme attribute this build knows')
  })

  await $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })
  expect(await run($, 'sauce')).toContain('Look:    on')
})

const LOCAL = 'C:\\Users\\someone\\AppData\\Local'
const ROAMING = 'C:\\Users\\someone\\AppData\\Roaming'
const HOME = 'C:\\Users\\someone'
const WINDOWS = { LOCALAPPDATA: LOCAL, APPDATA: ROAMING, USERPROFILE: HOME }
const APP = `${LOCAL}\\Claude-Data\\claude_1`
const ORANGE = '#F4900C'
const NIMBUS_RECORD = `${APP}\\claude-code-sessions\\a\\b\\nimbus-1.json`
const NIMBUS_TRANSCRIPT = `${HOME}\\.claude\\projects\\C--GitHub-nimbus\\cli-1.jsonl`
const SPLIT = {
  main_window: { panes: [{ col: 0, row: 0, kind: 'session', is_this_session: true }, { col: 1, row: 0, kind: 'session', session_id: 'nimbus-1' }] },
  this_session: { shown_in: 'the main pane' },
}

// The desktop app beneath /panes: its files, its window tool and the window's
// size. Harbor is in the first pane, nimbus in the second. The test changes
// `world` to move things.
function desktopApp(on: On, env: Record<string, string> = WINDOWS) {
  const world = {
    layout: SPLIT as unknown,
    calls: [] as string[],
    isHung: false,
    cwd: 'C:\\GitHub\\harbor',
    mtimes: {} as Record<string, number>,
    surfaces: ['desktop'] as ('desktop' | 'terminal')[],
    files: {
      [`${APP}\\claude_desktop_config.json`]: '{}',
      [`${APP}\\config.json`]: '{}',
      [NIMBUS_RECORD]: JSON.stringify({ cliSessionId: 'cli-1', cwd: 'C:\\GitHub\\nimbus' }),
      [NIMBUS_TRANSCRIPT]: `${JSON.stringify({ cwd: 'C:\\GitHub\\nimbus' })}\n`,
    } as Record<string, string>,
  }
  const themes: unknown[] = []
  mock.store(on, { colors: { harbor: GREEN, nimbus: ORANGE } })
  mock.env(on, env)
  const clock = mock.clock(on, { now: Date.UTC(2026, 10, 24, 18, 0, 0) })
  // Off Windows the engine takes C:\... for a relative path and puts a folder before it.
  const plain = (path: string) => path.replace(/^.*?(?=[A-Z]:\\)/, '')
  const read = (path: string) => {
    const text = world.files[plain(path)]
    if (text === undefined) throw new Error(`no such file: ${path}`)
    return text
  }
  on('fs.read', (_, e) => ({ value: e.path.endsWith('plugin.json') ? '{ "version": "9.9.9" }' : read(e.path) }) as any)
  on('fs.exists', (_, e) => ({ value: world.files[plain(e.path)] !== undefined }))
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: read(e.path).length, mtimeMs: world.mtimes[plain(e.path)] ?? 0 } }) as any)
  on('fs.list', (_, e) => {
    const folder = `${plain(e.path)}\\`
    const under = Object.keys(world.files).filter(f => f.startsWith(folder)).map(f => f.slice(folder.length).split('\\'))
    if (under.length === 0) throw new Error(`no such folder: ${folder}`)
    const kinds = new Map(under.map(parts => [parts[0]!, parts.length > 1 ? 'dir' : 'file']))
    return { value: [...kinds].map(([name, kind]) => ({ name, kind, size: 0 })) } as any
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '1920 1080 96\r\n', stderr: '' } }) as any)
  on('mcp.call', (_, e) => {
    world.calls.push(`${e.server} ${e.tool}`)
    if (world.isHung) return new Promise<never>(() => {})
    return { value: { content: [{ type: 'text', text: JSON.stringify(world.layout) }] } } as any
  })
  on('session.surfaces', () => ({ value: world.surfaces }))
  on('session.cwd', () => ({ value: world.cwd }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as any)
  on('tool.register', () => ({ value: { name: TOOL } }) as any)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as any)
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  return { world, themes, clock, tick: () => clock.advance(1500) }
}

const START = { cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true } as const

// The backdrop as drawn: the shader's values, and each pane slot's swatch.
async function backdrop($: any) {
  const ui = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'Backdrop', props: { plugin: PLUGIN, scene: 'panes' } })
  const shader = await ui.find({ type: 'Shader' })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()
  const colors = [...String(svg?.props.source).matchAll(/class="s"[^>]*fill="(#\w+)"/g)].map(m => m[1]!.toUpperCase())
  return { values: shader?.props.values, colors, source: String(svg?.props.source) }
}

test('/panes on adds the backdrop to the look and asks the app for its layout; /panes off takes it away', async ($, on) => {
  const { world, themes, tick } = desktopApp(on)
  await $.session.start(START)
  expect((themes.at(-1) as any).backdrop).toBeUndefined()
  expect(world.calls).toHaveLength(0) // off: nothing is read

  const answer = await run($, 'panes', 'on')
  expect(answer).toContain('Panes on, for every session')
  expect(answer).not.toContain('was not found')
  await tick()
  expect((themes.at(-1) as any).backdrop).toEqual({ scene: 'panes' })
  expect((themes.at(-1) as any).colors.label).toBe('HARBOR') // the rest of the look stays
  expect(world.calls).toContain('ccd_window get_window_layout')
  expect(await run($, 'sauce')).toContain('Panes:   on')

  expect(await run($, 'panes', 'off')).toContain('Panes off')
  expect((themes.at(-1) as any).backdrop).toBeUndefined()
  const calls = world.calls.length
  await tick()
  expect(world.calls).toHaveLength(calls)
})

test('/panes on is for the desktop app on Windows only: elsewhere it says so and changes nothing', async ($, on) => {
  const { world, themes, tick } = desktopApp(on, {})
  await $.session.start(START)
  expect(await run($, 'panes', 'on')).toContain('Windows only')
  expect(themes).toHaveLength(1)
  expect(await run($, 'sauce')).toContain('Panes:   off')
  await tick()
  expect(world.calls).toHaveLength(0)
})

test('a terminal session on Windows refuses /panes on, and polls nothing when it is on elsewhere', async ($, on) => {
  const { world, tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  world.surfaces = ['terminal']
  await $.session.start({ ...START, surface: 'terminal' })
  const calls = world.calls.length
  await tick()
  expect(world.calls).toHaveLength(calls)
  expect(await run($, 'panes', 'on')).toContain('Windows only')
})

test('the first pane\'s session paints every pane in its own project color', async ($, on) => {
  const { tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  await tick()
  const { values, colors } = await backdrop($)
  expect(colors.slice(0, 4)).toEqual([GREEN, '#000000', ORANGE, '#000000'])
  expect(values).toMatchObject({ s: 232 / 1920, t: 45 / 1080, rows: 0, c1: 0.5, c2: 2, c3: 2 })
})

test('the weather rides in a swatch of its own, over whatever the panes hold', async ($, on) => {
  const { tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  await tick()
  const swatch = async () => /class="w"[^>]*fill="(#\w+)"/.exec((await backdrop($)).source)?.[1]
  expect((await swatch())?.slice(0, 3)).toBe('#99') // November: leaves, the third kind of five
  expect(await run($, 'weather', 'show snow')).toContain('Weather: snow, always.\n')
  await tick()
  expect(await swatch()).toBe('#33b3a6')
  expect((await backdrop($)).colors).toHaveLength(8)
  await run($, 'weather', 'off')
  await tick()
  expect((await swatch())?.slice(0, 5)).toBe('#0000')
})

test('a pane whose session moved outside any project turns neutral', async ($, on) => {
  const { world, tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  world.files[NIMBUS_TRANSCRIPT] += `${JSON.stringify({ cwd: 'C:\\Temp' })}\n`
  await tick()
  expect((await backdrop($)).colors[2]).toBe('#000000')
  await tick() // unchanged since: the same answer from what was kept
  expect((await backdrop($)).colors[2]).toBe('#000000')
})

test('a pane whose files can\'t be read keeps its color and never holds up the others', async ($, on) => {
  const { world, tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  await tick()

  const record = world.files[NIMBUS_RECORD]!
  world.files[NIMBUS_RECORD] = record.slice(0, 20) // half written
  world.layout = { ...SPLIT, main_window: { ...SPLIT.main_window, sidebar_collapsed: true } }
  await tick()
  const torn = await backdrop($)
  expect(torn.values.s).toBe(0) // the layout still follows
  expect(torn.colors[2]).toBe(ORANGE)

  // The transcript moves to another folder, and is found again there.
  world.files[NIMBUS_RECORD] = record
  delete world.files[NIMBUS_TRANSCRIPT]
  world.files[`${HOME}\\.claude\\projects\\C--GitHub-harbor\\cli-1.jsonl`] = `${JSON.stringify({ cwd: 'C:\\GitHub\\harbor' })}\n`
  await tick()
  expect((await backdrop($)).colors[2]).toBe(ORANGE)
  await tick()
  expect((await backdrop($)).colors[2]).toBe(GREEN)
})

test('the app data folder is the one that holds this window\'s sessions, %APPDATA% included', async ($, on) => {
  const { world, tick } = desktopApp(on)
  const roaming = `${ROAMING}\\Claude`
  world.files[`${roaming}\\claude_desktop_config.json`] = '{}'
  world.files[`${roaming}\\config.json`] = '{ "bootFrameLayout": { "sidebarWidth": 480 } }'
  world.files[`${roaming}\\claude-code-sessions\\a\\b\\nimbus-1.json`] = world.files[NIMBUS_RECORD]!
  delete world.files[NIMBUS_RECORD]
  await $.session.start(START)
  await run($, 'panes', 'on')
  await tick()
  const { values, colors } = await backdrop($)
  expect(values.s).toBe(480 / 1920)
  expect(colors[2]).toBe(ORANGE)
})

test('/panes on says so when the app data folder is not found', async ($, on) => {
  const { world } = desktopApp(on)
  world.files = {}
  await $.session.start(START)
  expect(await run($, 'panes', 'on')).toContain('data folder was not found')
})

test('a session in a pop-out window paints it whole in its own color', async ($, on) => {
  const { world, tick } = desktopApp(on)
  world.layout = { main_window: { panes: [] }, this_session: { shown_in: 'a window of its own' } }
  await $.session.start(START)
  await run($, 'panes', 'on')
  await tick()
  const { values, colors } = await backdrop($)
  expect(colors[0]).toBe(GREEN)
  expect(values).toMatchObject({ s: 0, t: 0, rows: 0, c1: 2 })
})

// A project page (it has no session) beside harbor, as the app's layout and its saved panes show it.
function openPages(world: { layout: unknown; files: Record<string, string> }, ids: string[]) {
  const pages = ids.map((_, i) => ({ col: i + 1, row: 0, kind: 'project' }))
  world.layout = { ...SPLIT, main_window: { panes: [SPLIT.main_window.panes[0], ...pages] } }
  const extra = ids.map((id, i) => ({ ref: { kind: 'epitaxy-project', id }, pos: { col: i + 1, row: 0 } }))
  const state = { extraPanesByMode: { code: extra } }
  world.files[`${APP}\\claude_desktop_config.json`] = JSON.stringify({ preferences: { epitaxyPrefs: { 'desktop-frame.paneStore.v1': { state } } } })
}

test('a project page takes the color of the project it is linked to, and loses it with none', async ($, on) => {
  const { world, tick } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  expect(await run($, 'panes', 'project nimbus')).toContain('Panes are off')
  await run($, 'panes', 'on')
  await tick()
  expect((await backdrop($)).colors[2]).toBe('#000000')

  expect(await run($, 'panes', 'project Nimbus')).toContain('is nimbus now')
  await tick()
  expect((await backdrop($)).colors.slice(0, 4)).toEqual([GREEN, '#000000', ORANGE, '#000000'])

  await run($, 'panes', 'project none')
  await tick()
  expect((await backdrop($)).colors[2]).toBe('#000000')
})

test('a project page can be a project of its own: it takes a free color', async ($, on) => {
  const { world, tick } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  expect(await run($, 'panes', 'project Shop Floor')).toContain('shop floor now, a new project here')
  await tick()
  expect((await backdrop($)).colors[2]).toBe('#55ACEE') // green and orange are taken
})

test('with several project pages open, a link goes to the one not linked yet', async ($, on) => {
  const { world, tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  expect(await run($, 'panes', 'project nimbus')).toContain('No project page is open')
  openPages(world, ['chan_1', 'chan_2'])
  expect(await run($, 'panes', 'project nimbus')).toContain('Several project pages')
  openPages(world, ['chan_1'])
  await run($, 'panes', 'project nimbus')
  openPages(world, ['chan_2', 'chan_1'])
  expect(await run($, 'panes', 'project harbor')).toContain('is harbor now')
  await tick()
  const { colors } = await backdrop($)
  expect([colors[2], colors[4]]).toEqual([GREEN, ORANGE])
})

test('a linked page keeps its color while the app writes its config', async ($, on) => {
  const { world, tick } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  await run($, 'panes', 'project nimbus')
  await tick()
  world.files[`${APP}\\claude_desktop_config.json`] = '{ "pre' // half written
  await tick()
  expect((await backdrop($)).colors[2]).toBe(ORANGE)
  expect(await run($, 'panes', 'project harbor')).toContain('nothing changed')
})

test('pages are told apart by their place, not by the order the app lists them in', async ($, on) => {
  const { world, tick } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  await run($, 'panes', 'project nimbus')
  openPages(world, ['chan_1', 'chan_2'])
  const { panes } = (world.layout as any).main_window
  ;(world.layout as any).main_window.panes = [panes[0], panes[2], panes[1]]
  await tick()
  const { colors } = await backdrop($)
  expect([colors[2], colors[4]]).toEqual([ORANGE, '#000000'])
})

test('a page the app has not saved yet is not linked, and leaves the other page as it was', async ($, on) => {
  const { world, tick } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  await run($, 'panes', 'project nimbus')
  ;(world.layout as any).main_window.panes.push({ col: 2, row: 0, kind: 'project' })
  expect(await run($, 'panes', 'project harbor')).toContain('nothing changed')
  await tick()
  const { colors } = await backdrop($)
  expect([colors[2], colors[4]]).toEqual([ORANGE, '#000000'])
})

test('with no session id to go by, the app data folder is the one written last', async ($, on) => {
  const { world } = desktopApp(on)
  openPages(world, ['chan_1'])
  const old = `${APP}\\claude_desktop_config.json`
  const used = `${ROAMING}\\Claude\\claude_desktop_config.json`
  world.files[used] = world.files[old]!
  world.files[old] = '{}'
  world.mtimes = { [old]: 1, [used]: 2 }
  await $.session.start(START)
  await run($, 'panes', 'on')
  expect(await run($, 'panes', 'project nimbus')).toContain('is nimbus now')
})

test('unlinking a page frees the color a mistyped name took, but never a project\'s own', async ($, on) => {
  const { world } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  await run($, 'panes', 'project nimbsu')
  expect(await run($, 'project-color')).toContain('nimbsu')
  await run($, 'panes', 'project nimbus') // a new link frees it too
  expect(await run($, 'project-color')).not.toContain('nimbsu')
  await run($, 'panes', 'project none')
  expect(await run($, 'project-color')).toContain('nimbus')
})

test('a color a page took stays once a session of that project has opened', async ($, on) => {
  const { world } = desktopApp(on)
  openPages(world, ['chan_1'])
  await $.session.start(START)
  await run($, 'panes', 'on')
  await run($, 'panes', 'project tidal')
  world.cwd = 'C:\\GitHub\\tidal'
  await $.prompt.submit({ text: 'hello' } as any)
  await run($, 'panes', 'project none')
  world.cwd = 'C:\\GitHub\\harbor'
  expect(await run($, 'project-color')).toContain('tidal')
})

test('/panes project gives up on a window tool that never answers', async ($, on) => {
  const { world, clock } = desktopApp(on)
  await $.session.start(START)
  world.isHung = true
  await run($, 'panes', 'on')
  const answer = run($, 'panes', 'project nimbus')
  await clock.advance(3000)
  expect(await answer).toContain('did not answer')
})

test('/panes starts when the desktop app joins after the session has started', async ($, on) => {
  const { world, themes, tick } = desktopApp(on)
  await $.session.start(START)
  await run($, 'panes', 'on')
  world.surfaces = []
  await $.session.start({ ...START, surface: null })
  expect((themes.at(-1) as any).backdrop).toBeUndefined()
  const calls = world.calls.length

  world.surfaces = ['desktop']
  await $.session.attach({ clientId: 'app', surface: 'desktop' } as any)
  expect((themes.at(-1) as any).backdrop).toEqual({ scene: 'panes' })
  await tick()
  expect(world.calls.length).toBeGreaterThan(calls)
})

test('a window tool that never answers holds up neither the command nor a prompt', async ($, on) => {
  const { world } = desktopApp(on)
  world.isHung = true
  await $.session.start(START)
  expect(await run($, 'panes', 'on')).toContain('Panes on')
  await $.prompt.submit({ text: 'hello' } as any)
})
