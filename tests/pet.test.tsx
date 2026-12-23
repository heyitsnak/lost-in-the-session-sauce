import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { quoteFrom } from '../hooks/pet/memory'
import { assign } from '../hooks/pet/seed'
import { readProse } from '../hooks/pet/typos'
import { critterFrames, eggFrames, faceFrames, HEIGHT, WIDTH } from '../hooks/pet/species'
import type { Pet } from '../hooks/pet/species'

const PLUGIN = 'lost-in-the-session-sauce'
const CELL = { maxColumns: 56, floatColumns: 106, floatRows: 14, isWorking: false }
const DOWN = { type: 'down', x: 4, y: 3, button: 'left', in: 'critter' } as const

// The world beneath the mod: a session in C:\GitHub\harbor and a store holding `entries`.
function harbor(on: On, entries: Record<string, unknown> = {}, env: Record<string, string> = {}) {
  mock.store(on, entries)
  mock.env(on, env)
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 1, 18, 0, 0) })
  on('fs.read', () => ({ value: '{ "name": "lost-in-the-session-sauce", "version": "9.9.9" }' }) as any)
  on('session.cwd', () => ({ value: 'C:\\GitHub\\harbor' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', () => ({ value: { name: 'tool' } }) as any)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as any)
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'theme' } }))
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  on('prompt.submit', (_, e) => ({ text: (e as any).text }) as any)
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined } as any
  })
  return Object.assign(toasts, { clock })
}

/** The critter `/critter` names, read back out of what it said. */
function named(said: string): Pet {
  const m = /(\w+) the (\w+) \((\w+) eyes, (no hat|\w+)\)/.exec(said)
  expect(m).not.toBeNull()
  const [, name, species, eyes, hat] = m!
  return { name, species, eyes, hat: hat === 'no hat' ? 'none' : hat, personality: 'zen', hatchedAt: '' } as Pet
}

const start = ($: any) => $.session.start({ cwd: 'C:\\GitHub\\harbor', surface: 'desktop', isInteractive: true })
const mount = ($: any) => $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'BesidePrompt', props: CELL })
// What the sprite shows, as one text.
const shown = async (ui: any) => ((await ui.findAll({ type: 'Text', in: 'critter' })) as any[]).map(t => t.text).join('\n')
// What the bubble shows, as one text; empty when it is hidden.
const spoken = async (ui: any) => ((await ui.findAll({ type: 'Text', in: 'bubble' })) as any[]).map(t => t.text).join('\n')
// A rub back and forth over the critter: four turns of the pointer.
const rub = async (ui: any) => {
  for (const x of [2, 6, 2, 6, 2, 6]) {
    await ui.pointer({ type: 'move', x, y: 3, in: 'critter' })
  }
}
// A frame with its head turned a cell: -1 left, 1 right.
const turned = (rows: string[], split: number, turn: number) =>
  rows.map((r, i) => (i >= split || turn === 0 ? r : turn < 0 ? `${r.slice(1)} ` : ` ${r.slice(0, -1)}`))
// Every way a critter can look while awake and unpetted, as texts.
function poses(pet: Pet): string[] {
  const f = critterFrames(pet)
  return [f.idle, f.blink, f.up, f.down, f.left, f.right].flatMap(rows => [-1, 0, 1].map(t => turned(rows, f.split, t).join('\n')))
}
const run = async ($: any, args = '') => String((await $.command.run({ command: 'critter', args }))?.text)

/** Hatches `n` projects one after another on one machine. */
function hatchMany(salt: string, n: number) {
  const pets: Record<string, Pet> = {}
  for (let i = 0; i < n; i += 1) {
    pets[`p${i}`] = { ...assign(salt, pets, `p${i}`), hatchedAt: '2026-12-01T18:00:00.000Z' }
  }
  return Object.values(pets)
}

test('a machine uses every species once before one repeats', async () => {
  const first = hatchMany('salt-a', 12)
  expect(new Set(first.map(p => p.species)).size).toBe(12)
})

test('a species repeats only with new eyes, a new hat and a new personality, and no name twice', async () => {
  const pets = hatchMany('salt-a', 72)
  for (const a of pets) {
    for (const b of pets) {
      if (a !== b && a.species === b.species) {
        expect(a.eyes).not.toBe(b.eyes)
        expect(a.hat).not.toBe(b.hat)
        expect(a.personality).not.toBe(b.personality)
      }
    }
  }
  expect(new Set(pets.map(p => p.name)).size).toBe(72)
})

test('past the strong variations, still no two critters look alike', async () => {
  const looks = hatchMany('salt-a', 120).map(p => `${p.species} ${p.eyes} ${p.hat}`)
  expect(new Set(looks).size).toBe(120)
})

test("another machine's salt gives another list", async () => {
  const list = (salt: string) => hatchMany(salt, 12).map(p => `${p.species}:${p.name}`).join(' ')
  expect(list('salt-a')).toBe(list('salt-a'))
  expect(list('salt-a')).not.toBe(list('salt-b'))
})

test('a hat sits on the head: on a flat-topped critter it touches the face', async () => {
  const octopus: Pet = { species: 'octopus', eyes: 'soft', hat: 'bow', personality: 'snark', name: 'Octavia', hatchedAt: '' }
  const rows = critterFrames(octopus).idle
  const hat = rows.findIndex(r => r.includes('>o<'))
  expect(rows[hat + 1]).toContain('(u u)')
  // Centered over the face.
  expect(rows[hat]!.indexOf('>o<') + 1).toBe(rows[hat + 1]!.indexOf('(u u)') + 2)
  // A cat keeps its ears: the hat rests on them.
  const cat = critterFrames({ ...octopus, species: 'cat', hat: 'crown' }).idle
  const crown = cat.findIndex(r => r.includes('^^^'))
  expect(cat[crown + 1]).toContain('_/')
})

test('every frame is the cell: six rows of ten', async () => {
  const pet: Pet = { ...hatchMany('salt-a', 1)[0]! }
  const frames = [...eggFrames('HARBOR'), critterFrames(pet).idle, critterFrames(pet).blink]
  for (const frame of frames) {
    expect(frame).toHaveLength(HEIGHT)
    expect(frame.every(row => row.length === WIDTH)).toBe(true)
  }
  // Eyes shut is the only difference a blink makes.
  expect(critterFrames(pet).blink.join('\n')).toContain('-')
  expect(critterFrames(pet).blink).not.toEqual(critterFrames(pet).idle)
})

test('one click cracks the egg, and the crack heals when the clicks stop', async ($, on) => {
  harbor(on)
  await start($)
  const ui = await mount($)
  expect(await shown(ui)).toContain(',--.')
  expect(await shown(ui)).not.toContain('/\\/')

  await ui.pointer(DOWN)
  expect(await shown(ui)).toContain('| /\\/  |')
  await ui.pointer(DOWN)
  expect(await shown(ui)).toContain('|/\\/\\/\\|')

  await ui.advance(1500)
  expect(await shown(ui)).not.toContain('/\\/')
  expect(await run($)).toContain('an egg')
  await ui.unmount()
})

test('three quick clicks hatch the egg: lid off, a peek, then the critter, saved for the project', async ($, on) => {
  const toasts = harbor(on)
  await start($)
  const ui = await mount($)

  await ui.pointer(DOWN)
  await ui.pointer(DOWN)
  await ui.pointer(DOWN)
  expect(await shown(ui)).toContain('/\\/\\/\\') // the lid's jagged edge
  await ui.advance(300)
  expect(await shown(ui)).toContain('o  o')
  await ui.advance(600)

  const mine = named(await run($))
  expect(poses(mine)).toContain(await shown(ui))
  expect(toasts.join(' ')).toContain(`${mine.name} the ${mine.species} hatched in harbor`)

  // It says hello in a bubble, which goes away by itself.
  expect(await spoken(ui)).toContain(mine.name)
  await ui.advance(9000)
  expect(await spoken(ui)).toBe('')

  // A click on a critter cracks nothing: it pets it, and it stays the same critter.
  await ui.pointer(DOWN)
  expect(await shown(ui)).toContain('^')
  expect(await spoken(ui)).not.toBe('')
  await ui.advance(2000)
  expect(poses(mine)).toContain(await shown(ui))
  await ui.unmount()

  // Hatched once, it is a critter from the first draw of the next pane.
  const again = await mount($)
  expect(await shown(again)).toBe(critterFrames(mine).idle.join('\n'))
  await again.unmount()
})

test('a rub back and forth pets it: happy eyes, hearts, and a line of its own', async ($, on) => {
  harbor(on)
  await start($)
  await run($, 'hatch')
  const ui = await mount($)
  const idle = await shown(ui)
  expect(await spoken(ui)).toBe('')

  await rub(ui)
  expect(await shown(ui)).toContain('^')
  expect(await shown(ui)).toContain('<3')
  expect(await spoken(ui)).toMatch(/^\.-+\./)
  expect(await spoken(ui)).toMatch(/\*[a-z ]+\*/) // its species' sound, written out
  const first = await spoken(ui)

  // The happy face passes, and the next pet says something else.
  await ui.advance(2000)
  expect(await shown(ui)).not.toContain('<3')
  await ui.advance(8000)
  expect(await spoken(ui)).toBe('')
  await rub(ui)
  expect(await spoken(ui)).not.toBe(first)
  expect(await spoken(ui)).not.toBe('')
  void idle
  await ui.unmount()
})

test('a critter blinks now and then', async ($, on) => {
  harbor(on)
  await start($)
  expect(await run($, 'hatch')).toContain('harbor: hatched')
  const { blink, split } = critterFrames(named(await run($)))
  const shut = [-1, 0, 1].map(t => turned(blink, split, t).join('\n'))
  const ui = await mount($)

  let blinks = 0
  for (let i = 0; i < 100; i += 1) {
    await ui.advance(100)
    blinks += shut.includes(await shown(ui)) ? 1 : 0
  }
  expect(blinks).toBeGreaterThan(0)
  expect(blinks).toBeLessThan(20)
  await ui.unmount()
})

test('/critter hatch needs no click, /critter list names it, /critter reset puts the egg back', async ($, on) => {
  harbor(on)
  await start($)
  const ui = await mount($)

  expect(await run($, 'list')).toContain('No critter has hatched')
  expect(await run($, 'hatch')).toContain('harbor: hatched')
  expect(await run($, 'hatch')).toContain('already hatched')
  expect(await run($, 'list')).toMatch(/harbor\s+\w+ the \w+/)

  // Hats: put one on, take it off, and no hat that isn't one.
  expect(await run($, 'hat crown')).toContain('wears crown')
  expect(named(await run($)).hat).toBe('crown')
  expect(await shown(ui)).toContain('\\^^^/')
  expect(await run($, 'hat none')).toContain('no hat')
  expect(await run($, 'hat fez')).toContain('Hats: ')

  expect(await run($, 'reset')).toContain('the egg is back')
  expect(await run($, 'reset')).toContain('still an egg')
  expect(await run($)).toContain('an egg')
  await ui.unmount()

  const egg = await mount($)
  expect(await shown(egg)).toContain(',--.')
  await egg.unmount()
})

test('a reset egg hatches a different critter every time, live in the open pane too', async ($, on) => {
  harbor(on)
  await start($)
  const ui = await mount($)

  const had: Pet[] = []
  for (let i = 0; i < 12; i += 1) {
    expect(await run($, 'hatch')).toContain('harbor: hatched')
    had.push(named(await run($)))
    await run($, 'reset')
    expect(await shown(ui)).toContain(',--.')
  }
  expect(new Set(had.map(p => p.species)).size).toBe(12)
  // Every species had once: the first comes round again as someone else.
  await run($, 'hatch')
  const next = named(await run($))
  const twin = had.find(p => p.species === next.species)!
  expect(next.name).not.toBe(twin.name)
  expect(next.eyes).not.toBe(twin.eyes)
  await ui.unmount()
})

test('with every other species taken, a reset still brings someone new', async () => {
  const pets: Record<string, Pet> = {}
  hatchMany('salt-a', 12).forEach((pet, i) => (pets[`p${i}`] = pet))
  const { p11: was, ...others } = pets
  const next = assign('salt-a', others, 'p11', [was!])
  expect(next.species).toBe(was!.species) // the only one no project here holds
  expect(next.name).not.toBe(was!.name)
  expect(next.eyes).not.toBe(was!.eyes)
  expect(next.personality).not.toBe(was!.personality)
})

test('the finder catches real typos and leaves real words, code and names alone', async () => {
  const none = new Set<string>()
  const typo = (text: string) => readProse(text, none).typo
  // Typos people really make.
  expect(typo('a comptuer cant have two the same')).toEqual({ word: 'comptuer', meant: 'computer' })
  expect(typo('in a seperate running session')).toEqual({ word: 'seperate', meant: 'separate' })
  expect(typo('for the differnt types')).toEqual({ word: 'differnt', meant: 'different' })
  // An honest miss: 'bassed' reads as bass + ed.
  expect(typo('random selection pool bassed on timestamp')).toBeUndefined()
  expect(typo('this is me typeing a prompt wrong')).toEqual({ word: 'typeing', meant: 'typing' })
  expect(typo('seeing and agreeing and making it')).toBeUndefined()
  // Spelled right, with endings; and things that are not prose.
  expect(typo('running the tests again and making changes quickly')).toBeUndefined()
  expect(typo('run `comptuer --seperate` in ~/src/comptuer and ask Octavia')).toBeUndefined()
  // A word the project keeps typing is its own.
  expect(readProse('feed the critters again', new Set(['critter'])).typo).toBeUndefined()
  // A real word the first, smaller list lacked and laughed at.
  expect(typo('the egg hatched')).toBeUndefined()
})

test('a quote is one short clause of the prompt, never a command or code', async () => {
  expect(quoteFrom('merge it when CI is green. then deploy', 0)).toBe('merge it when CI is green')
  expect(quoteFrom('/critter hat crown please now', 0)).toBeUndefined()
  expect(quoteFrom('ok', 0)).toBeUndefined()
})

test('a typo in a prompt gets a laugh written in character, and is remembered', async ($, on) => {
  const world = harbor(on)
  const asked: any[] = []
  on('model.complete', (_, e) => {
    asked.push(e)
    return { value: { isAnswered: true, text: "*snort* 'comptuer'. sure.", usage: {} } } as any
  })
  await start($)
  await run($, 'hatch')
  expect(await run($, 'haiku on')).toContain('Haiku lines are on')
  const ui = await mount($)

  await $.prompt.submit({ text: 'my comptuer is slow today. merge it when green' } as any)
  await world.clock.advance(10)
  expect(await spoken(ui)).toContain("'comptuer'")
  expect(String(asked[0]?.prompt)).toContain("probably meant 'computer'")
  expect(String(asked[0]?.system)).toContain('Snark level')

  const memory = await run($, 'memory')
  expect(memory).toContain('1 typos laughed at')
  expect(memory).toContain('comptuer (computer)')
  expect(memory).toContain("'my comptuer is slow today'")

  expect(await run($, 'forget')).toContain('memory is empty')
  expect(await run($, 'memory')).toContain('0 prompts heard')
  await ui.unmount()
})

test('when the model says it is no typo, nothing is said and the word is learned', async ($, on) => {
  const world = harbor(on)
  on('model.complete', () => ({ value: { isAnswered: true, text: 'NO', usage: {} } }) as any)
  await start($)
  await run($, 'hatch')
  await run($, 'haiku on')
  const ui = await mount($)

  await $.prompt.submit({ text: 'ask the shard about the bsuite sims' } as any)
  await world.clock.advance(10)
  expect(await spoken(ui)).toBe('')
  expect(await run($, 'memory')).toContain('0 typos laughed at')
  await ui.unmount()
})

test('an egg hears nothing', async ($, on) => {
  harbor(on)
  await start($)
  await $.prompt.submit({ text: 'my comptuer is slow today' } as any)
  expect(await run($, 'memory')).toContain('0 prompts heard')
})

test('left alone, a critter makes its own sound now and then; an egg stays quiet', async ($, on) => {
  harbor(on)
  await start($)
  const egg = await mount($)
  await egg.advance(200000)
  expect(await spoken(egg)).toBe('')
  await egg.unmount()

  await run($, 'hatch')
  const ui = await mount($)
  let noises = 0
  let quiet = 0
  for (let i = 0; i < 400; i += 1) {
    await ui.advance(1000)
    const text = await spoken(ui)
    if (text === '') {
      quiet += 1
    } else {
      noises += 1
      expect(text).toMatch(/\| \*[a-z ]+\* \|/) // just the sound, nothing else
    }
  }
  expect(noises).toBeGreaterThan(1)
  expect(quiet).toBeGreaterThan(noises * 5) // mostly it is quiet
  await ui.unmount()
})

test('out of focus for a while it sleeps, and wakes when the window is back', async ($, on) => {
  harbor(on)
  await start($)
  await run($, 'hatch')
  const ui = await mount($)
  const awake = await shown(ui)

  await ui.setWindowFocused(false)
  await ui.advance(3000)
  expect(await shown(ui)).toBe(awake) // not yet
  await ui.advance(4000)
  const asleep = await shown(ui)
  expect(asleep).toMatch(/[zZ]/)
  expect(asleep).toContain('-') // eyes shut

  await ui.setWindowFocused(true)
  await ui.advance(300)
  expect(await shown(ui)).not.toMatch(/[zZ]/)
  await ui.unmount()
})

test('while Claude works it turns its head left, its eyes go between the transcript and up, never down', async ($, on) => {
  harbor(on)
  await start($)
  await run($, 'hatch')
  const f = critterFrames(named(await run($)))
  const text = (rows: string[], turn: number) => turned(rows, f.split, turn).join('\n')
  const ui: any = await $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'BesidePrompt', props: { ...CELL, isWorking: true } } as any)
  const seen = new Set<string>()
  for (let i = 0; i < 80; i += 1) {
    await ui.advance(300)
    seen.add(await shown(ui))
  }
  await ui.unmount()
  // Head turned left the whole time; eyes up, left and down in turn; a blink now and then.
  for (const look of seen) {
    // (The first frame, before it has turned, is its idle one.)
    expect([...[f.up, f.left, f.blink].map(rows => text(rows, -1)), text(f.idle, 0), text(f.blink, 0)]).toContain(look)
  }
  expect(seen).toContain(text(f.up, -1))
  expect(seen).toContain(text(f.left, -1))
  expect(seen).not.toContain(text(f.down, -1))
})

test('left alone it does a small action now and then: a glance, a head turn, a bob or a jump', async ($, on) => {
  harbor(on)
  await start($)
  await run($, 'hatch')
  const pet = named(await run($))
  const idle = critterFrames(pet).idle.join('\n')
  const ui: any = await mount($)
  let resting = 0
  let lifts = 0
  const seen = new Set<string>()
  for (let i = 0; i < 1500; i += 1) {
    await ui.advance(200)
    const look = await shown(ui)
    seen.add(look)
    resting += look === idle ? 1 : 0
    // A bob or a jump lifts the head by a quarter row.
    lifts += ((await ui.findAll({ type: 'Box', in: 'critter' })) as any[]).some(b => b.props?.top === -0.25) ? 1 : 0
  }
  await ui.unmount()
  for (const look of seen) {
    expect(poses(pet)).toContain(look) // never anything but its own frames
  }
  expect(seen.size).toBeGreaterThan(4) // several different actions
  expect(lifts).toBeGreaterThan(0)
  expect(resting).toBeGreaterThan(1500 * 0.6) // mostly it rests
})

test('a glance changes both eyes together and nothing else', async () => {
  const octopus: Pet = { species: 'octopus', eyes: 'soft', hat: 'bow', personality: 'snark', name: 'Octavia', hatchedAt: '' }
  const f = critterFrames(octopus)
  expect(f.idle.join('\n')).toContain('(u u)')
  expect(f.left.join('\n')).toContain('(< <)')
  expect(f.right.join('\n')).toContain('(> >)')
  expect(f.up.join('\n')).toContain('(" ")')
  expect(f.down.join('\n')).toContain('(v v)')
  for (const rows of [f.left, f.right, f.up, f.down]) {
    expect(rows.filter((row, i) => row !== f.idle[i])).toHaveLength(1) // only the eye row
  }
  // The head is the hat and the face; the tentacles are the body.
  expect(f.idle.slice(f.split).join('\n')).toContain('|||')
  expect(f.idle.slice(0, f.split).join('\n')).toContain('(u u)')
})

test('/critter narrow face shrinks a critter to one line in a narrow pane; a wide pane and the terminal keep it whole', async ($, on) => {
  harbor(on)
  await start($)
  await run($, 'hatch')
  const pet = named(await run($))
  const narrow = () => $.ui.mount({ plugin: PLUGIN, surface: 'desktop', component: 'BesidePrompt', props: { ...CELL, maxColumns: 0 } } as any)

  expect(await run($, 'narrow')).toContain('float whole')
  const whole = await narrow()
  expect((await whole.find({ type: 'Client', key: 'critter' }))?.props.height).toBe(6)
  await whole.unmount()

  expect(await run($, 'narrow face')).toContain('one-line face')
  const face = await narrow()
  expect((await face.find({ type: 'Client', key: 'critter' }))?.props.height).toBe(1)
  expect(await shown(face)).toBe(faceFrames(pet).idle.join('\n'))
  expect((await shown(face)).split('\n')).toHaveLength(1)
  await face.unmount()

  // A wide pane keeps the whole critter whatever the setting.
  const wide = await mount($)
  expect((await wide.find({ type: 'Client', key: 'critter' }))?.props.height).toBe(6)
  await wide.unmount()

  // The terminal shows the whole critter too.
  expect(await run($, 'narrow float')).toContain('float whole')
  const term = await $.ui.mount({ plugin: PLUGIN, surface: 'terminal', component: 'BesidePrompt', props: { ...CELL, floatRows: 8 } } as any)
  expect((await term.find({ type: 'Client', key: 'critter' }))?.props.height).toBe(6)
  await term.unmount()
})

test('a cloud session draws no critter, since its page cannot load one', async ($, on) => {
  harbor(on, {}, { CLAUDE_CODE_REMOTE: 'true' })
  await start($)
  await run($, 'hatch')
  const ui = await mount($)
  expect(await ui.find({ type: 'Client', key: 'critter' })).toBeFalsy()
  expect(await ui.find({ type: 'Client', key: 'bubble' })).toBeFalsy()
  await ui.unmount()
})

test('Haiku is opt-in: until it is turned on no model is called, and a typo gets a canned laugh', async ($, on) => {
  const world = harbor(on)
  let calls = 0
  on('model.complete', () => {
    calls += 1
    return { value: { isAnswered: true, text: 'written by the model', usage: {} } } as any
  })
  await start($)
  await run($, 'hatch')
  expect(await run($, 'haiku')).toContain('Haiku lines are off')
  const ui = await mount($)

  await $.prompt.submit({ text: 'my comptuer is slow today' } as any)
  await world.clock.advance(10)
  expect(calls).toBe(0)
  expect(await spoken(ui)).toContain("'comptuer'")
  expect(await spoken(ui)).toContain("'computer'")
  expect(await run($, 'memory')).toContain('1 typos laughed at')
  await ui.unmount()
})

test('the memory dissolves by itself: quotes and typos after a week', async ($, on) => {
  const world = harbor(on)
  await start($)
  await run($, 'hatch')
  await $.prompt.submit({ text: 'my comptuer is slow today' } as any)
  await world.clock.advance(10)
  expect(await run($, 'memory')).toContain("'my comptuer is slow today'")
  expect(await run($, 'memory')).toContain('comptuer (computer)')

  await world.clock.advance(6 * 24 * 60 * 60 * 1000)
  expect(await run($, 'memory')).toContain("'my comptuer is slow today'") // six days on, still there

  await world.clock.advance(2 * 24 * 60 * 60 * 1000)
  const later = await run($, 'memory')
  expect(later).toContain('Quotes kept (0 of 24)')
  expect(later).toContain('Typos: none')
  expect(later).toContain('1 prompts heard') // the counts stay
})

test('any git repository is a project, by its folder name; a folder that is none has no project', async ($, on) => {
  mock.store(on, {})
  mock.env(on, {})
  mock.clock(on, { now: Date.UTC(2026, 11, 1, 18, 0, 0) })
  on('fs.read', () => ({ value: '{ "name": "lost-in-the-session-sauce", "version": "9.9.9" }' }) as any)
  on('command.register', (_, e) => ({ value: { command: e.name } }) as any)
  on('tool.register', () => ({ value: { name: 'tool' } }) as any)
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'theme' } }))
  on('theme.clear', () => ({ value: { isDrawn: false, reason: 'cleared' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  let cwd = '/home/sam/src/Lighthouse/packages/api'
  let root: string | null = '/home/sam/src/Lighthouse'
  on('session.cwd', () => ({ value: cwd }))
  on('session.repo', () => ({ value: root === null ? null : { root, remote: null, internal: false, name: null } }) as any)
  await $.session.start({ cwd, surface: 'desktop', isInteractive: true } as any)

  expect(await run($)).toContain('lighthouse: an egg')

  cwd = '/home/sam/Downloads'
  root = null
  expect(await run($)).toContain('Sessions outside a project')
})

test('a build older than the critter spot is told once; a new enough one is not', async ($, on) => {
  const toasts = harbor(on)
  let base = '2.1.300'
  on('session.version', () => ({ value: { version: base, base, builtAt: '' } }) as any)
  await start($)
  await start($)
  expect(toasts.filter(t => t.includes('critters need Claude Code 2.1.331'))).toHaveLength(1)

  base = '2.2.0'
  const quiet = toasts.length
  await start($)
  expect(toasts.length).toBe(quiet)
})
