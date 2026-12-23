import type { CommandSpec, EngineInterface, On } from 'claude-code'

import { forgetShown, lookIsOn, setLook, showLook } from './look'
import { chatNameOf, chatProblem, giveProject } from './chat'
import { haikuIsOn, narrowOf, setHaiku, setNarrow } from './beside'
import { appDirs, linkPage, panesAreOn, panesCanRun, setPanes, startPanes } from './panes'
import { forget, memoryOf } from './pet/memory'
import { hatch, petOf, registryOf, setHat, STRAY, unhatch } from './pet/seed'
import { HAT_IDS } from './pet/species'
import type { HatId, Pet } from './pet/species'
import { claim, colorFor, colorNamed, colorsOf, emojiOf, GRAY, isCloud, nextColor, PALETTE, projectNow, saveColors, swatch } from './project'
import { cityOf, KINDS, readWeather, setWeather, weatherLine, zoneNow } from './weather'

// Slash commands that change the look without a Claude turn. Each answers in
// the transcript for the person alone (the model never reads it), and runs at
// once, even mid-turn.
//
//   /look [on|off]                             this project's look (look.ts)
//   /panes [on|off|project <name>]             each split pane's color behind it (panes.tsx)
//   /weather [on|<place>|season|show|off]      what falls over that backdrop (weather.ts)
//   /next-color                                this project's next color in line
//   /project-color [name|#RRGGBB|none]         the palette, or set a color
//   /sauce [project <name>]                    what this session shows, or names its project (chat.ts)
//   /refresh-color                             set the look again; say which code runs
//   /critter [hatch|hat <name>|list|reset]     this project's critter (pet/)

const SPECS: readonly CommandSpec[] = [
  {
    name: 'next-color',
    description: "Move this project to the next color in line that no other project uses.",
    immediate: true,
  },
  {
    name: 'project-color',
    description: "Show the palette, or set this project's color: a name (teal), #RRGGBB, or none.",
    argumentHint: '[name|#RRGGBB|none]',
    immediate: true,
  },
  {
    name: 'look',
    description: "Turn this project's look on or off: message tint, tool cards and its own sound, in its color.",
    argumentHint: '[on|off]',
    immediate: true,
  },
  {
    name: 'panes',
    description: "Turn each split pane's own color behind it on or off, or say which project an open project page is (the desktop app on Windows).",
    argumentHint: '[on|off|project <name>|project none]',
    immediate: true,
  },
  {
    name: 'weather',
    description: 'What drifts over the /panes backdrop: by the season (default), live for your area or a place, one kind always, or nothing.',
    argumentHint: '[on|<place>|season|show <kind>|off]',
    immediate: true,
  },
  {
    name: 'sauce',
    description: 'Show what this session draws: project, color, look, and these commands. Or name the project of a chat that is in no project folder.',
    argumentHint: '[project <name>|project none]',
    immediate: true,
  },
  {
    name: 'refresh-color',
    description: "Set the look again, redraw the band, and say whether this session runs the mod's latest code.",
    immediate: true,
  },
  {
    name: 'critter',
    description: "Show this project's critter, hatch its egg without clicking, list every critter here, or put the egg back.",
    argumentHint: '[hatch|hat <name>|narrow float|face|memory|forget|list|reset]',
    immediate: true,
  },
]

// When this copy of the code loaded (a session start, or a reload after a save) and the version it was.
let loaded: { version: string; at: number } | undefined

async function versionOnDisk($: EngineInterface) {
  try {
    const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)) as { version?: string }
    return manifest.version ?? '?'
  } catch {
    return '?'
  }
}

/** The version and load time of the code running now, as ISO time; undefined before session.start. */
export function loadedInfo() {
  return loaded === undefined ? undefined : { version: loaded.version, at: new Date(loaded.at).toISOString() }
}

/** Notes the version and time this code loaded; session.start runs it, and a reload runs session.start again. */
export async function noteLoad($: EngineInterface) {
  loaded = { version: await versionOnDisk($), at: await $.clock.now() }
}

const NOT_IN_PROJECT = 'This session is not in a project (a git repository, or a folder under GitHub\\ or dev/), so it has no color of its own.'

const said = (text: string) => ({ text, isTextDisplayOnly: true as const })

// The commands still to register: a refusal at the start is tried once more at the first prompt.
let left: readonly CommandSpec[] = SPECS

export function commandsLeft() {
  return left.length > 0
}

/** Registers the commands still left; on the last try a refusal is told as a toast. */
export async function offerCommands($: EngineInterface, isLastTry: boolean) {
  const failed: CommandSpec[] = []
  for (const spec of left) {
    try {
      await $.command.register(spec)
    } catch (error) {
      failed.push(spec)
      if (isLastTry) {
        $.ui.toast(`lost-in-the-session-sauce: /${spec.name} is not available (${String(error)})`)
      }
    }
  }
  left = isLastTry ? [] : failed
}

async function nextColorCommand($: EngineInterface) {
  const project = await projectNow($)
  if (project === undefined) {
    return said(NOT_IN_PROJECT)
  }
  const colors = await colorsOf($)
  const was = colorFor(colors, project)
  const { color, sharedWith } = nextColor(colors, project)
  await saveColors($, { ...colors, [project]: color })
  await showLook($)
  $.ui.invalidate('ui.render')
  const shared = sharedWith === undefined ? '' : ` Every palette color is taken, so it shares with ${sharedWith}.`
  return said(`${project}: ${swatch(was)} → ${swatch(color)}.${shared} New sessions of it title with ${emojiOf(color)}.`)
}

async function palette($: EngineInterface, project: string | undefined) {
  const colors = await colorsOf($)
  const owners = (c: string) =>
    Object.keys(colors)
      .filter(p => colors[p]!.toUpperCase() === c)
      .join(', ')
  const rows = PALETTE.map(c => `  ${swatch(c).padEnd(18)} ${owners(c) || '-'}`)
  const mine = project === undefined ? `No project: ${swatch(GRAY)}.` : `${project}: ${swatch(colorFor(colors, project))}.`
  return (
    `${mine}\nPalette, in the order /next-color walks it:\n${rows.join('\n')}\n` +
    '/project-color <name|#RRGGBB> sets this project\'s; "none" forgets it, so it takes the next free one.'
  )
}

async function projectColorCommand($: EngineInterface, args: string) {
  const word = args.trim().toLowerCase()
  const project = await projectNow($)
  if (word === '' || word === 'list') {
    return said(await palette($, project))
  }
  if (project === undefined) {
    return said(NOT_IN_PROJECT)
  }
  if (word === 'next') {
    return nextColorCommand($)
  }

  const colors = { ...(await colorsOf($)) }
  const was = colorFor(colors, project)
  if (word === 'none') {
    delete colors[project]
  } else {
    const color = colorNamed(word)
    if (color === undefined) {
      return said(`"${args.trim()}" is not a palette name or #RRGGBB.\n${await palette($, project)}`)
    }
    colors[project] = color
  }
  // A forgotten color is taken again at once: the first free one.
  const now = colorFor(colors, project)
  await saveColors($, { ...colors, [project]: now })
  await showLook($)
  $.ui.invalidate('ui.render')
  const sharer = Object.keys(colors).find(p => p !== project && colors[p]!.toUpperCase() === now.toUpperCase())
  const shared = sharer === undefined ? '' : ` ${sharer} has it too.`
  return said(`${project}: ${swatch(was)} → ${swatch(now)}.${shared} New sessions of it title with ${emojiOf(now)}.`)
}

async function sauceCommand($: EngineInterface, args: string) {
  const word = args.trim()
  if (!/^project(\s|$)/i.test(word)) {
    return statusCommand($)
  }
  const name = chatNameOf(word.slice(7))
  if (name === '') {
    return said("/sauce project <name> gives this chat a project, by name; /sauce project none takes it away.")
  }
  await giveProject($, name === 'none' ? undefined : name)
  await claim($)
  await showLook($)
  $.ui.invalidate('ui.render')
  return statusCommand($)
}

async function statusCommand($: EngineInterface) {
  const project = await projectNow($)
  const isNameless = project === undefined && (await isCloud($))
  const why = isNameless ? ` (${chatProblem()}; /sauce project <name> names it)` : ''
  const color = project === undefined ? GRAY : colorFor(await colorsOf($), project)
  return said(
    `Project: ${project ?? 'none'}${why}\n` +
      `Color:   ${swatch(color)}\n` +
      `Look:    ${(await lookIsOn($, project)) ? 'on' : 'off'}\n` +
      `Panes:   ${(await panesAreOn($)) ? 'on' : 'off'}\n` +
      `Weather: ${await weatherLine($)}\n` +
      `Critter: ${await critterLine($, project)}\n` +
      'Commands: /look [on|off] · /panes [on|off|project <name>] · /weather [on|<place>|season|show <kind>|off] · /next-color · /project-color [name|#RRGGBB|none] · /sauce [project <name>] · /refresh-color · /critter\n' +
      'Or ask Claude: "make this project teal".',
  )
}

const LOOK_ABOUT =
  'The look: your messages tinted and tool rows carded in the project color, ' +
  'and the project\'s own chord when a turn is done or Claude waits on you (the speaker in the title bar turns sound on).'

async function lookCommand($: EngineInterface, args: string) {
  const word = args.trim().toLowerCase()
  const project = await projectNow($)
  if (word === 'on' || word === 'off') {
    await setLook($, project, word === 'on')
    await showLook($)
  } else if (word !== '') {
    return said(`/look on or /look off.\n${LOOK_ABOUT}`)
  }
  const whose = project ?? 'Sessions outside a project'
  const others = word === '' ? '' : ' Its other open sessions follow at their next message.'
  return said(`${whose}: look ${(await lookIsOn($, project)) ? 'on' : 'off'}.${others}\n${LOOK_ABOUT}`)
}

const PANES_ABOUT =
  'Panes: in split view, each pane gets its own project color behind it: a faint tint, a thin line and glow ' +
  'along its edges that brighten near the pointer, and a glow and click rings in that color. ' +
  'It is the look of the session in the first pane, so the look must be on there. While on, that session reads ' +
  "the app's window layout and saved panes, each pane's session record and the end of its transcript (for its folder), " +
  'and runs a short PowerShell command for the window size when it changes. Nothing leaves your machine.'

async function panesCommand($: EngineInterface, args: string) {
  const word = args.trim().toLowerCase()
  if (word === 'on' && !(await panesCanRun($))) {
    return said(`/panes works in the desktop app on Windows only, for now.\n${PANES_ABOUT}`)
  }
  if (word === 'project' || word.startsWith('project ')) {
    const name = word.slice(8).trim()
    if (name === '') {
      return said("/panes project <name> gives the open project page that project's color; /panes project none takes it away.")
    }
    if (!(await panesAreOn($)) || !(await panesCanRun($))) {
      return said('Panes are off here. Run /panes on first, in the desktop app on Windows.')
    }
    return said(await linkPage($, name))
  }
  if (word === 'on' || word === 'off') {
    await setPanes($, word === 'on')
    await showLook($)
    await startPanes($)
  } else if (word !== '') {
    return said(`/panes on, /panes off or /panes project <name>.\n${PANES_ABOUT}`)
  }
  const others = word === '' ? '' : ' Other open sessions follow at their next message.'
  const missing = word === 'on' && (await appDirs($)).length === 0
  const problem = missing ? "\nBut the app's data folder was not found, so split panes stay neutral on this machine." : ''
  return said(`Panes ${(await panesAreOn($)) ? 'on' : 'off'}, for every session.${others}${problem}\n${PANES_ABOUT}`)
}

const SHOWN = KINDS.filter(kind => kind !== 'none')
const WEATHER_ABOUT =
  '/weather season follows the date and your time zone, and sends nothing. /weather on is live for your time zone\'s city, ' +
  '/weather <place> for another: each asks Open-Meteo (open-meteo.com) for that place\'s weather, about every half hour. ' +
  `/weather show <${SHOWN.join('|')}> keeps one; /weather off has none.`

async function weatherCommand($: EngineInterface, args: string) {
  const text = args.trim()
  const word = text.toLowerCase()
  if (word === 'off' || word === 'season') {
    await setWeather($, { mode: word })
  } else if (word === 'show' || word.startsWith('show ')) {
    const kind = SHOWN.find(k => k === word.slice(5).trim())
    if (kind === undefined) {
      return said(`/weather show <${SHOWN.join('|')}>.`)
    }
    await setWeather($, { mode: 'show', kind })
  } else if (text !== '') {
    const place = word === 'on' ? undefined : text
    const asked = place ?? cityOf(zoneNow())
    if (asked === undefined) {
      return said(`Your time zone (${zoneNow()}) names no city, so nothing changed. Name a place: /weather <place>.`)
    }
    try {
      await readWeather($, asked)
    } catch (error) {
      return said(`The weather for ${asked} can't be read, so nothing changed: ${error instanceof Error ? error.message : String(error)}.`)
    }
    await setWeather($, place === undefined ? { mode: 'live' } : { mode: 'live', place })
  }
  const isDrawn = (await panesAreOn($)) && (await panesCanRun($))
  const problem = isDrawn ? '' : '\nIt draws on the /panes backdrop, which is off here: /panes on, in the desktop app on Windows.'
  return said(`Weather: ${await weatherLine($)}.${problem}\n${WEATHER_ABOUT}`)
}

const about = (pet: Pet) => `${pet.name} the ${pet.species} (${pet.eyes} eyes, ${pet.hat === 'none' ? 'no hat' : pet.hat})`

async function critterLine($: EngineInterface, project: string | undefined) {
  const pet = await petOf($, project)
  return pet ? `${about(pet)}, hatched ${pet.hatchedAt.slice(0, 10)}` : 'an egg. Triple-click it, or /critter hatch.'
}

async function critterCommand($: EngineInterface, args: string) {
  const word = args.trim().toLowerCase()
  const project = await projectNow($)
  const whose = project ?? 'Sessions outside a project'

  if (word === 'list') {
    const pets = Object.entries((await registryOf($))?.pets ?? {})
    const rows = pets.map(([p, pet]) => `  ${(p === STRAY ? '(no project)' : p).padEnd(20)} ${about(pet)}, ${pet.personality}`)
    return said(pets.length === 0 ? 'No critter has hatched on this machine yet.' : `Critters on this machine:\n${rows.join('\n')}`)
  }
  if (word === 'hatch') {
    const had = await petOf($, project)
    const pet = await hatch($, project)
    $.ui.invalidate('ui.render')
    return said(`${whose}: ${had ? 'already hatched,' : 'hatched'} ${about(pet)}.`)
  }
  if (word === 'reset') {
    const was = await unhatch($, project)
    $.ui.invalidate('ui.render')
    return said(
      was
        ? `${whose}: ${was.name} is forgotten and the egg is back. Its next hatch is a different critter.`
        : `${whose}: still an egg.`,
    )
  }
  if (word === 'hat' || word.startsWith('hat ')) {
    const hat = word.slice(4).trim() as HatId
    if (!HAT_IDS.includes(hat)) {
      return said(`Hats: ${HAT_IDS.join(', ')}. /critter hat <one of them>.`)
    }
    const pet = await setHat($, project, hat)
    if (typeof pet === 'string') {
      return said(`${whose}: ${pet}`)
    }
    $.ui.invalidate('ui.render')
    return said(`${whose}: ${pet.name} ${hat === 'none' ? 'wears no hat' : `wears ${hat}`} now.`)
  }
  if (word === 'narrow' || word.startsWith('narrow ')) {
    const how = word.slice(7).trim()
    if (how === 'float' || how === 'face') {
      await setNarrow($, how)
      $.ui.invalidate('ui.render')
    } else if (how !== '') {
      return said('/critter narrow float or /critter narrow face.')
    }
    const now = await narrowOf($)
    return said(
      `In a pane with no room beside the message box, critters ${now === 'face' ? 'shrink to a one-line face' : 'float whole over the band'} (${now}). ` +
        'Every project on this machine follows; other open sessions at their next redraw.',
    )
  }
  if (word === 'haiku' || word.startsWith('haiku ')) {
    const how = word.slice(6).trim()
    if (how === 'on' || how === 'off') {
      await setHaiku($, how === 'on')
    } else if (how !== '') {
      return said('/critter haiku on or /critter haiku off.')
    }
    return said(
      (await haikuIsOn($))
        ? 'Haiku lines are on: each typo laugh and each quote said back is one small Haiku call on your account, written in character. /critter haiku off stops them.'
        : 'Haiku lines are off: critters say their own canned lines and no model is called. /critter haiku on lets Haiku write the typo laughs and the quotes said back (one small call each).',
    )
  }
  if (word === 'memory') {
    const m = await memoryOf($, project)
    const jargon = Object.keys(m.words).filter(w => m.words[w]! >= 2)
    const quotes = m.quotes.map(q => `  '${q}'`).join('\n') || '  none'
    return said(
      [
        `${whose}: ${m.prompts} prompts heard, ${m.pets} pets, ${m.laughs} typos laughed at.`,
        `Quotes kept (${m.quotes.length} of 24):`,
        quotes,
        `Typos: ${m.typos.map(t => `${t.word} (${t.meant})`).join(', ') || 'none'}`,
        `Project words it knows: ${jargon.join(', ') || 'none'}`,
        "Kept in the mod's store on this machine. It dissolves by itself: quotes and typos after a week, words a month after they were last typed. /critter forget empties it now.",
      ].join('\n'),
    )
  }
  if (word === 'forget') {
    await forget($, project)
    return said(`${whose}: its memory is empty.`)
  }
  if (word !== '') {
    return said('/critter, /critter hatch, /critter hat <name>, /critter narrow float|face, /critter haiku on|off, /critter memory, /critter forget, /critter list or /critter reset.')
  }
  const m = await memoryOf($, project)
  return said(`${whose}: ${await critterLine($, project)}\nRemembers ${m.quotes.length} quotes and ${m.laughs} typos; petted ${m.pets} times. /critter memory shows them.`)
}

const WATCH = 'CLAUDE_CODE_PLUGIN_DIR_WATCH'

async function refreshCommand($: EngineInterface) {
  forgetShown()
  await showLook($)
  $.ui.invalidate('ui.render')
  if (commandsLeft()) {
    await offerCommands($, true)
  }

  const disk = await versionOnDisk($)
  const isWatched = (await $.env.get('CLAUDE_CODE_PLUGIN_DIR_WATCH')) === '1'
  const when = loaded === undefined ? 'at an unknown time' : `at ${new Date(loaded.at).toLocaleTimeString()}`
  const runs = loaded === undefined ? `the code on disk is ${disk}` : `this session runs ${loaded.version}, loaded ${when}`
  const behind = loaded !== undefined && loaded.version !== disk ? ` The folder holds ${disk}.` : ''
  const how = isWatched
    ? 'The mod folder is watched: a saved edit reloads the mod by itself once the folder is quiet, and the load time above moves.'
    : `The mod folder is not watched, so code edits load only in a new session. With ${WATCH}=1 in ~/.claude/settings.json "env", a saved edit reloads by itself.`
  const look = (await lookIsOn($, await projectNow($))) ? 'Look set again' : 'Look is off'
  return said(`${look}. Band redrawn.\nCode: ${runs}.${behind}\n${how}`)
}

const failed = (name: string) => said(`lost-in-the-session-sauce: /${name} failed (the debug log has why).`)

export function commands(on: On) {
  on('command.run', { command: 'next-color' }, $ => nextColorCommand($)).catch(() => failed('next-color'))
  on('command.run', { command: 'project-color' }, ($, e) => projectColorCommand($, e.args)).catch(() =>
    failed('project-color'),
  )
  on('command.run', { command: 'look' }, ($, e) => lookCommand($, e.args)).catch(() => failed('look'))
  on('command.run', { command: 'panes' }, ($, e) => panesCommand($, e.args)).catch(() => failed('panes'))
  on('command.run', { command: 'weather' }, ($, e) => weatherCommand($, e.args)).catch(() => failed('weather'))
  on('command.run', { command: 'sauce' }, ($, e) => sauceCommand($, e.args)).catch(() => failed('sauce'))
  on('command.run', { command: 'refresh-color' }, $ => refreshCommand($)).catch(() => failed('refresh-color'))
  on('command.run', { command: 'critter' }, ($, e) => critterCommand($, e.args)).catch(() => failed('critter'))
}
