import type { EngineInterface } from 'claude-code'

import { foundProject, givenProject } from './chat'
import { distance } from './paint'
import { hash } from './pet/random'

// Which project a session is in, and its color. Colors live in each person's
// own store (across sessions), never in this file. A project with no color
// gets the first palette color no other project uses, so colors stay unique.

export const GRAY = '#6B7280'
export const HEX = /^#[0-9a-fA-F]{6}$/
const COLORS = 'colors'
/** {project: color} a linked project page took for a project no session has opened yet (panes.tsx). */
const LENT = 'lentColors'

// Bright enough to read on the band's dark shade (contrast 3.9 and up), far
// enough apart to tell side by side. Each has its own emoji for a session
// title: circles first, then hearts/food where no circle exists, squares for
// the second eight, then hearts, flowers and the like for the third ten. The
// order is the order "next in line" walks; new colors go on the end, so a
// project keeps the color it has.
const SWATCHES: readonly (readonly [hex: string, emoji: string, name: string])[] = [
  ['#78B159', '🟢', 'green'],
  ['#F4900C', '🟠', 'orange'],
  ['#55ACEE', '🔵', 'blue'],
  ['#AA8ED6', '🟣', 'purple'],
  ['#FDCB58', '🟡', 'yellow'],
  ['#DD2E44', '🔴', 'red'],
  ['#C1694F', '🟤', 'brown'],
  ['#E6E7E8', '⚪', 'white'],
  ['#2DD4BF', '🩵', 'teal'],
  ['#F472B6', '🩷', 'pink'],
  ['#A8A33B', '🫒', 'olive'],
  ['#8C9EFF', '🫐', 'indigo'],
  ['#FF6B6B', '🟥', 'coral'],
  ['#FDBA74', '🟧', 'peach'],
  ['#FEF08A', '🟨', 'lemon'],
  ['#A3E635', '🟩', 'lime'],
  ['#3B82F6', '🟦', 'royal'],
  ['#E879F9', '🟪', 'fuchsia'],
  ['#D2B48C', '🟫', 'tan'],
  ['#94A3B8', '⬜', 'slate'],
  ['#06B6D4', '💙', 'cyan'],
  ['#8B5CF6', '💜', 'violet'],
  ['#86EFAC', '💚', 'mint'],
  ['#EA580C', '🧡', 'rust'],
  ['#FACC15', '💛', 'gold'],
  ['#FDA4AF', '🌸', 'rose'],
  ['#DB2777', '🌺', 'magenta'],
  ['#22C55E', '🍀', 'clover'],
  ['#B7791F', '🤎', 'bronze'],
  ['#A5F3FC', '🧊', 'ice'],
]
export const EMOJI: Record<string, string> = Object.fromEntries(SWATCHES.map(([hex, emoji]) => [hex, emoji]))
export const PALETTE = SWATCHES.map(([hex]) => hex)
const NAME_OF: Record<string, string> = Object.fromEntries(SWATCHES.map(([hex, , name]) => [hex, name]))
const HEX_OF: Record<string, string> = Object.fromEntries(SWATCHES.map(([hex, , name]) => [name, hex]))

/** A palette color's name ("orange"), or the hex itself for a custom one. */
export function nameOf(color: string) {
  return NAME_OF[color.toUpperCase()] ?? color.toUpperCase()
}

/** "#RRGGBB" or a palette name ("teal") as #RRGGBB; undefined for anything else. */
export function colorNamed(text: string) {
  const word = text.trim().toLowerCase()
  return HEX.test(word) ? word.toUpperCase() : HEX_OF[word]
}

/** One line for a color: emoji, name and hex. */
export function swatch(color: string) {
  const name = nameOf(color)
  return name.startsWith('#') ? `${emojiOf(color)} ${name}` : `${emojiOf(color)} ${name} ${color.toUpperCase()}`
}

/** The palette emoji nearest a color (a custom #RRGGBB included); ⚫ for gray. */
export function emojiOf(color: string) {
  const hex = color.toUpperCase()
  if (hex === GRAY) {
    return '⚫'
  }
  const nearest = PALETTE.reduce((best, h) => (distance(hex, h) < distance(hex, best) ? h : best))
  return EMOJI[nearest] ?? '⚫'
}

/**
 * C:\GitHub\<project>\... or ~/dev/<project>/... (worktrees included), else
 * <project>/.claude/worktrees/... anywhere.
 */
export function projectOf(cwd: string) {
  const m = /[\\/](?:GitHub|dev)[\\/]([^\\/]+)/i.exec(cwd) ?? /([^\\/]+)[\\/]\.claude[\\/]worktrees[\\/]/.exec(cwd)
  return m?.[1]?.toLowerCase()
}

export type ProjectMap = Record<string, string>

/** A {project: value} map kept in the store under `key`; {} until one is saved. */
export async function mapOf($: EngineInterface, key: string): Promise<ProjectMap> {
  const stored = await $.store.get(key)
  return stored && typeof stored === 'object' ? (stored as ProjectMap) : {}
}

export function colorsOf($: EngineInterface) {
  return mapOf($, COLORS)
}

export async function saveColors($: EngineInterface, colors: ProjectMap) {
  await $.store.set(COLORS, colors)
}

/**
 * The project's color, or the one it would get: the first palette color no
 * project uses, else (palette used up) the palette in turn.
 */
export function colorFor(colors: ProjectMap, project: string) {
  if (colors[project]) {
    return colors[project]
  }
  const used = new Set(Object.values(colors).map(c => c.toUpperCase()))
  return PALETTE.find(c => !used.has(c)) ?? PALETTE[Object.keys(colors).length % PALETTE.length]!
}

/**
 * The next color in line for a project: the next palette color after its own
 * that no other project uses. With the palette used up, the next one anyway,
 * shared with the project named in `sharedWith`.
 */
export function nextColor(colors: ProjectMap, project: string): { color: string; sharedWith?: string } {
  const owner = (c: string) => Object.keys(colors).find(p => p !== project && colors[p]!.toUpperCase() === c)
  const from = PALETTE.indexOf(colorFor(colors, project).toUpperCase())
  for (let step = 1; step < PALETTE.length; step += 1) {
    const color = PALETTE[(from + step) % PALETTE.length]!
    if (owner(color) === undefined) {
      return { color }
    }
  }
  const color = PALETTE[(from + 1) % PALETTE.length]!
  return { color, sharedWith: owner(color) }
}

/** Whether this is a cloud session. Its store starts empty and ends with its machine. */
export async function isCloud($: EngineInterface) {
  return (await $.env.get('CLAUDE_CODE_REMOTE').catch(() => undefined)) === 'true'
}

/**
 * The session's project: the name the person gave this chat (/sauce project) first, then the path
 * rule above, so a GitHub/ or dev/ folder and Claude's own worktrees name it as before. Any other folder inside a git repository is that repository's
 * project, by its folder name (the main working tree's, for a worktree). Else the project a cloud
 * chat belongs to (chat.ts). Else none.
 */
export async function projectNow($: EngineInterface): Promise<string | undefined> {
  const given = await givenProject($).catch(() => undefined)
  if (given !== undefined) {
    return given
  }
  const byPath = projectOf(await $.session.cwd())
  if (byPath !== undefined) {
    return byPath
  }
  const repo = await $.session.repo().catch(() => null)
  const name = repo?.root.split(/[\\/]/).filter(Boolean).pop()
  return name?.toLowerCase() ?? foundProject()
}

/** This session's project (undefined outside one), its name as drawn, and its color. */
export type Here = { project: string | undefined; name: string; color: string }

export async function here($: EngineInterface): Promise<Here> {
  const project = await projectNow($)
  const color = project ? colorFor(await colorsOf($), project) : GRAY
  return { project, name: (project ?? 'no project').toUpperCase(), color }
}

/**
 * A project's first color. In a cloud session, whose store knows no other
 * project, it comes from the name: the first free one would be the same green
 * for every project, and this one is the same each time.
 */
async function firstColor($: EngineInterface, colors: ProjectMap, project: string) {
  const own = PALETTE[hash(project) % PALETTE.length]!
  const isFree = !Object.values(colors).some(c => c.toUpperCase() === own)
  return isFree && (await isCloud($)) ? own : colorFor(colors, project)
}

/** Saves this session's project's color if it has none yet. */
export async function claim($: EngineInterface) {
  const project = await projectNow($)
  if (!project) {
    return
  }
  await keepColor($, project)
  const colors = await colorsOf($)
  if (colors[project]) {
    return
  }
  await saveColors($, { ...colors, [project]: await firstColor($, colors, project) })
  $.ui.invalidate('ui.render')
}

/** Gives a project with no color the next free one, on loan to a project page. Resolves it, or undefined if the project has its own. */
export async function lendColor($: EngineInterface, project: string) {
  const colors = await colorsOf($)
  if (colors[project]) {
    return undefined
  }
  const color = colorFor(colors, project)
  await $.store.set(LENT, { ...(await mapOf($, LENT)), [project]: color })
  await saveColors($, { ...colors, [project]: color })
  return color
}

/** Ends a loan: the project keeps its color. */
async function keepColor($: EngineInterface, project: string) {
  const { [project]: lent, ...rest } = await mapOf($, LENT)
  if (lent !== undefined) {
    await $.store.set(LENT, rest)
  }
  return lent
}

/** Frees a color on loan, for a project no page is linked to any more. One that was changed since is the person's choice, and stays. */
export async function returnColor($: EngineInterface, project: string) {
  const lent = await keepColor($, project)
  const { [project]: color, ...rest } = await colorsOf($)
  if (lent !== undefined && color === lent) {
    await saveColors($, rest)
  }
}
