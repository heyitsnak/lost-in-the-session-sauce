import type { EngineInterface, ThemeColors, ThemeSetArgs, ThemeSound, ThemeStyle } from 'claude-code'

import { shade, tint } from './paint'
import { panesBackdrop } from './panes'
import { type Here, here, mapOf, PALETTE } from './project'

// The look, all in the project's color, set as the session's theme:
//   colors    your messages' bubble tinted with it
//   style     a strip of it down your messages' right edge; tool rows in a card bordered with it
//   sound     the project's own chord when a turn is done or Claude waits on you
//             (silent until the speaker in the session's title bar is on)
//   backdrop  only after /panes on: each split pane's own color behind it (panes.tsx)
// On for every project; /look off turns it off for one.

const KEY = 'looksOff'
/** Sessions outside a project share one switch, under this key. */
const NO_PROJECT = '-'

export async function lookIsOn($: EngineInterface, project: string | undefined) {
  return (await mapOf($, KEY))[project ?? NO_PROJECT] === undefined
}

export async function setLook($: EngineInterface, project: string | undefined, isOn: boolean) {
  const off = { ...(await mapOf($, KEY)) }
  const key = project ?? NO_PROJECT
  if (isOn) {
    delete off[key]
  } else {
    off[key] = 'off'
  }
  await $.store.set(KEY, off)
}

const hex = (color: string) => color as `#${string}`

// The four message colors follow light and dark; a raw color in `style` doesn't.
function colorsFor({ name, color }: Here): ThemeColors {
  return {
    v: 1,
    label: name,
    inputs: {
      light: { 'bg-user-message': hex(tint(color, 0.2)), 'text-user-message': '#1C1C1C' },
      dark: { 'bg-user-message': hex(shade(color, 0.32)), 'text-user-message': '#F4F4F4' },
    },
  }
}

// Your message: its bubble in the message colors above, and a strip of the
// project color down its right edge. A border draws all four sides, so the
// strip is a hard shadow pushed right. (What once moved messages left
// was a rail wrapping their row, since removed; a UserMessage rule by itself
// is first tried here, in 0.15.0.)
function styleFor({ color }: Here): ThemeStyle {
  return {
    UserMessage: {
      backgroundColor: 'bg-user-message',
      color: 'text-user-message',
      shadow: { x: 4, y: 0, blur: 0, color: hex(color) },
    },
    ToolUse: { backgroundColor: 'surface-1', borderColor: hex(`${color}80`), borderWidth: 1, radius: 8, paddingX: 8 },
  }
}

// Each palette color gets its own root and chord: roots walk the circle of
// fifths so neighbors in the palette sound far apart, and every twelve colors
// take the next chord shape. A custom color hashes to a slot.
const SHAPES = [
  [0, 4, 7],
  [0, 7, 12],
  [0, 5, 9],
] as const
const hz = (semitones: number) => Math.round(523.25 * 2 ** (semitones / 12) * 100) / 100 // from C5

function slotOf(color: string) {
  const i = PALETTE.indexOf(color.toUpperCase())
  return i >= 0 ? i : [...color.toUpperCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7)
}

function soundFor({ color }: Here): ThemeSound {
  const slot = slotOf(color)
  const root = ((slot * 7) % 12) - 5 // G4 up to F#5
  const shape = SHAPES[Math.floor(slot / 12) % SHAPES.length]!
  return {
    cues: {
      done: {
        layers: [{ wave: 'bell', notes: shape.map(s => hz(root + s)), step: 0.09, gain: 0.3, release: 0.9 }],
        reverb: 0.25,
      },
      ask: {
        layers: [{ wave: 'triangle', notes: [hz(root), hz(root + 5)], step: 0.14, gain: 0.22, attack: 0.01, release: 0.35 }],
        reverb: 0.2,
      },
    },
  }
}

export function lookFor(p: Here): ThemeSetArgs {
  return { colors: colorsFor(p), style: styleFor(p), sound: soundFor(p) }
}

// The look this session holds now, as JSON, or `off`; undefined until one is set.
let shown: string | undefined

/** Makes the next showLook set the theme again, even if nothing has changed. */
export function forgetShown() {
  shown = undefined
}

/**
 * Sets the session's theme to the project's look, or clears it after /look off,
 * when it isn't already. A theme is one per session and a set replaces it. It
 * clears only a look this code set, so another mod's theme stands.
 */
export async function showLook($: EngineInterface) {
  const p = await here($)
  if (!(await lookIsOn($, p.project))) {
    if (shown !== undefined && shown !== 'off') {
      await $.theme.clear()
    }
    shown = 'off'
    return
  }
  const backdrop = await panesBackdrop($).catch(() => undefined)
  const look: ThemeSetArgs = backdrop ? { ...lookFor(p), backdrop } : lookFor(p)
  const key = JSON.stringify(look)
  if (key === shown) {
    return
  }
  try {
    const set = await $.theme.set(look)
    if (!set.isDrawn) {
      // To the debug log alone: with no option the line lands in the transcript.
      await $.ui.log(`look: ${set.reason}`, { to: 'debug' })
    }
  } catch (error) {
    // A build that doesn't take style or sound refuses the whole set: no look there.
    await $.ui.log(`look refused: ${String(error)}`, { to: 'debug' })
  }
  shown = key
}
