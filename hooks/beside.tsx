import type { EngineInterface, On } from 'claude-code'

import type { BubbleProps } from './pet/bubble'
import { hash } from './pet/random'
import { hear, laughedAt, learn, petted } from './pet/memory'
import { hatch, petOf } from './pet/seed'
import type { Pet } from './pet/species'
import type { Typo } from './pet/typos'
import type { SpriteProps } from './pet/sprite'
import { critterFrames, eggFaces, eggFrames, faceFrames, HEIGHT, WIDTH } from './pet/species'
import { ABOUT, bubbleRows, line, noise, noisesOf } from './pet/voice'
import { here } from './project'

// The project's critter, in the spot beside the message box (new in 2.1.331):
// an egg in the project's color until it is hatched, then the critter.
// pet/sprite.tsx draws and animates it and pet/bubble.tsx shows what it says;
// this file places them, saves a hatch, and picks the words.
//
// Where it goes, as measured in real panes:
// - below: in the row under the prompt, where the pane has room beside the
//   message box (desktop panes: 33-66 columns; the terminal: 59);
// - above: floated onto the band's right end, where it has none (narrow split
//   panes: 0 columns, yet 106 to float in);
// - neither: it passes.
// The bubble always floats: above the band, or above a floating critter.

const SPRITE = 'critter'
const BUBBLE = 'bubble'
const WORK_EVERY = 4 // it speaks up at about one prompt in four

// What this session's critter said last. `n` counts the lines, so the bubble shows each once.
let said = { text: '', n: 0 }
let prompts = 0
// How the cell was last drawn, for the props a hatch hands straight back to the sprite.
let drawn = { isFace: false, isWorking: false }

/** What the sprite draws for this session's project: its egg, and its critter once hatched. */
async function spriteProps($: EngineInterface): Promise<SpriteProps> {
  const { project, name, color } = await here($)
  const pet = await petOf($, project).catch(() => undefined)
  const frames = pet ? (drawn.isFace ? faceFrames(pet) : critterFrames(pet)) : null
  return { color, egg: drawn.isFace ? eggFaces() : eggFrames(name), pet: frames, isWorking: drawn.isWorking, seed: hash(name) }
}

const HAIKU = 'critterHaiku'

/** Whether lines may be written by Haiku: off until the person turns it on, since each one costs a small call. */
export async function haikuIsOn($: EngineInterface) {
  return (await $.store.get(HAIKU)) === true
}

export async function setHaiku($: EngineInterface, isOn: boolean) {
  await $.store.set(HAIKU, isOn)
}

/** Whether this session runs in a cloud container, whose page loads no surface modules: the critter steps aside there. */
async function inCloud($: EngineInterface) {
  return (await $.env.get('CLAUDE_CODE_REMOTE').catch(() => undefined)) === 'true'
}

// The critter's spot beside the prompt arrived in this build of Claude Code.
const NEEDS = [2, 1, 331] as const
let isSupportSaid = false

/** Says once, as a toast, when this build is too old to draw critters. The band and the look still work. */
export async function checkSupport($: EngineInterface) {
  if (isSupportSaid) {
    return
  }
  const { base } = await $.session.version()
  const have = String(base ?? '').split(/[.-]/).map(n => Number(n) || 0)
  // The first part that differs decides.
  const at = NEEDS.findIndex((need, i) => (have[i] ?? 0) !== need)
  const isOlder = at >= 0 && (have[at] ?? 0) < NEEDS[at]!
  if (isOlder) {
    isSupportSaid = true
    $.ui.toast(`lost-in-the-session-sauce: critters need Claude Code ${NEEDS.join('.')} or newer (this is ${base}). The band and the look still work.`)
  }
}

const NARROW = 'critterNarrow'
export type Narrow = 'float' | 'face'

/** What a critter does in a pane with no room beside the message box: float whole over the band, or shrink to a face. */
export async function narrowOf($: EngineInterface): Promise<Narrow> {
  return (await $.store.get(NARROW)) === 'face' ? 'face' : 'float'
}

export async function setNarrow($: EngineInterface, narrow: Narrow) {
  await $.store.set(NARROW, narrow)
}

/** Says a line of the critter's, led by its species' own sound, if this project has hatched one. */
async function speak($: EngineInterface, kind: 'hello' | 'pet' | 'work') {
  const { project } = await here($)
  const pet = await petOf($, project)
  if (!pet) {
    return
  }
  say($, pet, line(pet.personality, kind, said.n, pet.name))
}

/** Shows `text` in the bubble. About one line in three is led by the species' sound. */
function say($: EngineInterface, pet: Pet, text: string) {
  const lead = said.n % 3 === 0 ? `${noise(pet.species, said.n / 3)} ` : ''
  said = { text: `${lead}${text}`, n: said.n + 1 }
  $.ui.invalidate('ui.render')
}

/** One short line written in the critter's character by the small model; undefined if it gave none, or if the person has not turned that on (`/critter haiku on`). */
async function written($: EngineInterface, pet: Pet, ask: string): Promise<string | undefined> {
  if (!(await haikuIsOn($))) {
    return undefined // not opted in: the caller says its canned line
  }
  const { snark, about } = ABOUT[pet.personality] ?? ABOUT.zen
  const reply = await $.model.complete({
    model: 'haiku',
    system:
      `You are ${pet.name}, a tiny ASCII ${pet.species} who lives beside a developer's prompt box. ` +
      `Your personality: ${about}. Snark level ${snark} of 5. ` +
      'Answer with ONE line of at most 60 characters: plain text, no emoji, no quotation marks around the whole line, no stage directions.',
    prompt: ask,
    maxTokens: 60,
    timeoutMs: 8000,
  })
  const text = reply.isAnswered ? reply.text.trim().split('\n')[0]!.slice(0, 80) : ''
  return text === '' ? undefined : text
}

/** Laughs at a typo, unless the model says it is none: then the word is the project's own from now on. */
async function laugh($: EngineInterface, project: string | undefined, pet: Pet, typo: Typo) {
  const line = await written(
    $,
    pet,
    `The developer just typed '${typo.word}' and probably meant '${typo.meant}'. Laugh, chortle or snicker at the typo in character, ` +
      `with '${typo.word}' in single quotes in your line. If '${typo.word}' is not really a misspelling (a name, jargon, a real word), answer exactly: NO`,
  ).catch(() => undefined)
  if (line?.toUpperCase().startsWith('NO')) {
    await learn($, project, typo.word)
    return
  }
  await laughedAt($, project, typo)
  say($, pet, line ?? `'${typo.word}'? you meant '${typo.meant}'. heh.`)
}

/** Quotes a snippet the developer typed earlier, out of context. Never says it remembers. */
async function recall($: EngineInterface, pet: Pet, quote: string) {
  const line = await written(
    $,
    pet,
    `Here is a snippet of something a developer typed: '${quote}'. Quote a few of its words in single quotes, out of context, ` +
      'like a line from a film, and add a short remark in character. Never say you remember, heard, noted or kept it.',
  ).catch(() => undefined)
  say($, pet, line ?? `'${quote}'`)
}

/**
 * A prompt went in. The critter keeps a little of it, laughs if it holds a typo, and now and
 * then says a line or a quote back. register.tsx calls this; nothing here holds the prompt up:
 * a line the model writes is asked for on a timer, after the prompt has gone on.
 */
export async function heardPrompt($: EngineInterface, text: string) {
  const { project } = await here($)
  const pet = await petOf($, project)
  if (!pet) {
    return // an egg hears nothing
  }
  prompts += 1
  const { typo, memory } = await hear($, project, text)
  if (typo) {
    $.clock.after(0, () => void laugh($, project, pet, typo).catch(() => undefined))
  } else if (prompts % WORK_EVERY === 0) {
    // Turn about: a line of its own, then a quote said back.
    const quote = memory.quotes[(prompts * 7) % Math.max(1, memory.quotes.length)]
    if (quote !== undefined && (prompts / WORK_EVERY) % 2 === 0) {
      $.clock.after(0, () => void recall($, pet, quote).catch(() => undefined))
    } else {
      await speak($, 'work')
    }
  }
}

export function beside(on: On) {
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const { maxColumns, floatColumns } = e.props
    if ((e.surface !== 'desktop' && e.surface !== 'terminal') || (await inCloud($))) {
      return next(e)
    }
    const isInRow = maxColumns >= WIDTH
    if (!isInRow && floatColumns < WIDTH) {
      return next(e)
    }
    const { Box, Client } = $.ui.resolve(e)
    // One row: a narrow pane when the person chose the face. The terminal shows the whole critter
    // as the desktop does.
    const isFace = !isInRow && (await narrowOf($).catch(() => 'float')) === 'face'
    drawn = { isFace, isWorking: e.props.isWorking }
    const props = await spriteProps($)
    const sprite = <Client key={SPRITE} module="./pet/sprite.tsx" width={WIDTH} height={isFace ? 1 : HEIGHT} props={props} />
    const rows = said.text === '' ? [] : bubbleRows(said.text, Math.max(10, Math.min(22, floatColumns - 6)))
    // Its idle noises: now and then, with nothing else to say, it makes its sound.
    const pet = await petOf($, (await here($)).project).catch(() => undefined)
    const idle = pet ? noisesOf(pet.species).map(sound => bubbleRows(sound)) : []
    const words: BubbleProps = { color: props.color, rows, n: said.n, ms: 2500 + said.text.length * 60, idle, seed: props.seed }
    const bubble = <Client key={BUBBLE} module="./pet/bubble.tsx" props={words} />

    if (isInRow) {
      // The critter in the row under the prompt; its bubble floats above the band.
      return (
        <Box>
          {sprite}
          <Box position="absolute" anchor="above" right={0}>
            {bubble}
          </Box>
        </Box>
      )
    }
    // A cell of width 0 takes no room; the float's right edge is the prompt's.
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={0} flexDirection="column" alignItems="flex-end">
          {bubble}
          {sprite}
        </Box>
      </Box>
    )
  })

  // The app does not redraw the cell when Claude starts or stops working, so a turn's start
  // and end redraw it.
  on('turn.start', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
  }).catch(($, e, next) => next(e))
  on('turn.complete', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
  }).catch(($, e, next) => next(e))

  // The sprite posts a hatch (the third click) or a pet (a rub back and forth).
  on('ui.message', async ($, e, next) => {
    const type = (e.data as { type?: unknown } | null)?.type
    if (e.element !== SPRITE || (type !== 'hatch' && type !== 'pet')) {
      return next(e)
    }
    if (type === 'pet') {
      await petted($, (await here($)).project).catch(() => undefined)
      await speak($, 'pet')
      return {}
    }
    const { project } = await here($)
    const pet = await hatch($, project)
    $.ui.toast(`${pet.name} the ${pet.species} hatched${project ? ` in ${project}` : ''}.`)
    await speak($, 'hello')
    // The critter goes back as the sprite's next props.
    return { props: await spriteProps($) }
  }).catch(($, e, next) => next(e)) // a failed save leaves the egg; the sprite puts it back
}
