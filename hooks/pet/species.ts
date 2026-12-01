import { hash } from './random'

// What a critter can be, and how it is drawn: plain ASCII, heavy glyphs (the
// app draws the cell at about 10 px a row, where `.` and `,` almost vanish).
// Every frame is HEIGHT rows of WIDTH cells, the critter standing on the last.

export const WIDTH = 10
export const HEIGHT = 6

// A body: `1` and `2` are its eyes, `head` the column its hat is centered on.
// `isFlat`: its first row is only the flat top of its head, so a hat takes that row's place
// and sits right on the face. On any other body (ears, antennae, claws) the hat rests on the first row.
// `neck`: how many of its rows are its head (2 unless said), for a head turn or a head bob.
type Body = { rows: readonly string[]; head: number; isFlat?: boolean; neck?: number }

const BODIES = {
  cat: { rows: [' /\\_/\\ ', '( 1.2 )', ' > ^ < ', '(_)-(_)'], head: 3, neck: 3 },
  owl: { rows: ['  ___  ', ' {1v2} ', ' |)__) ', ' -"-"- '], head: 3, isFlat: true },
  bunny: { rows: [' (\\_/) ', ' (1.2) ', ' ( : ) ', ' (")(")'], head: 3 },
  frog: { rows: [' _   _ ', '(1)-(2)', '/  ~  \\', '\\_____/', '_/   \\_'], head: 3 },
  robot: { rows: ['  _|_  ', ' [1_2] ', '/|___|\\', '  d b  '], head: 3 },
  ghost: { rows: ['  .-.  ', ' (1 2) ', ' | O | ', ' |   | ', " '~~~' "], head: 3, isFlat: true },
  crab: { rows: ['(\\/) (\\/)', ' \\(1 2)/ ', ' /|___|\\ '], head: 4 },
  octopus: { rows: ['  ___  ', ' (1 2) ', ' /|||\\ ', '/ ||| \\'], head: 3, isFlat: true },
  duck: { rows: ['   __    ', ' <(1 )___', '  ( ._> /', "   '---' "], head: 3, isFlat: true },
  blob: { rows: ['  .--.  ', ' ( 12 ) ', '(  ~~  )', '(______)'], head: 3, isFlat: true },
  beaver: { rows: [' .---.   ', '( 1 2 )  ', ' \\ " /   ', '/|___|\\=='], head: 3, neck: 3, isFlat: true },
  termite: { rows: ['  \\ /  ', ' (1 2) ', '-(___)-', '-(___)-'], head: 3 },
} satisfies Record<string, Body>

const EYES = { open: 'oo', wide: 'OO', round: '@@', star: '**', soft: 'uu', googly: '66' }

const HATS = {
  none: '',
  hardhat: '[===]',
  crown: '\\^^^/',
  tophat: '_|=|_',
  bow: '>o<',
  beanie: '(___)',
  flower: '-@-',
  party: '/*\\',
}

export type SpeciesId = keyof typeof BODIES
export type EyesId = keyof typeof EYES
export type HatId = keyof typeof HATS

export const SPECIES_IDS = Object.keys(BODIES) as SpeciesId[]
export const EYES_IDS = Object.keys(EYES) as EyesId[]
export const HAT_IDS = Object.keys(HATS) as HatId[]

// Who it is, for the talking still to come. Kept now so no two critters of one
// species share one.
export const PERSONALITY_IDS = ['hype', 'zen', 'worrier', 'shop', 'deadpan', 'drama', 'grump', 'gremlin', 'snark'] as const
export type PersonalityId = (typeof PERSONALITY_IDS)[number]

export const NAMES: Record<SpeciesId, readonly string[]> = {
  cat: ['Pixel', 'Mittens', 'Biscuit', 'Whisker', 'Pounce', 'Socks'],
  owl: ['Glimmer', 'Hoot', 'Sage', 'Blink', 'Dusk', 'Pip'],
  bunny: ['Tally', 'Clover', 'Hopper', 'Nibble', 'Dash', 'Tuft'],
  frog: ['Ribbit', 'Lily', 'Croak', 'Puddle', 'Mossy', 'Bog'],
  robot: ['Bolt', 'Widget', 'Sprocket', 'Beep', 'Rivet', 'Gizmo'],
  ghost: ['Hollow', 'Boo', 'Wisp', 'Sheet', 'Murmur', 'Drift'],
  crab: ['Pinchy', 'Scuttle', 'Clack', 'Snips', 'Barnacle', 'Sidle'],
  octopus: ['Inkwell', 'Squish', 'Octavia', 'Tangle', 'Sucker', 'Blot'],
  duck: ['Howard', 'Quackers', 'Waddle', 'Drake', 'Bill', 'Paddle'],
  blob: ['Gloop', 'Jelly', 'Blorp', 'Squidge', 'Wobble', 'Goo'],
  beaver: ['Chip', 'Timber', 'Gnaw', 'Lodge', 'Kindling', 'Splinter'],
  termite: ['Nibs', 'Munch', 'Sawdust', 'Tunnel', 'Crumb', 'Borer'],
}

/** One project's critter, as the store keeps it. */
export type Pet = {
  species: SpeciesId
  eyes: EyesId
  hat: HatId
  personality: PersonalityId
  name: string
  /** ISO time it hatched. */
  hatchedAt: string
}

/** A stored value as a Pet, or undefined if it is not one this code can draw. */
export function asPet(value: unknown): Pet | undefined {
  const pet = value as Partial<Pet> | null | undefined
  const isKnown =
    pet != null &&
    typeof pet === 'object' &&
    pet.species !== undefined &&
    pet.species in BODIES &&
    pet.eyes !== undefined &&
    pet.eyes in EYES &&
    pet.hat !== undefined &&
    pet.hat in HATS &&
    typeof pet.name === 'string'
  return isKnown ? (pet as Pet) : undefined
}

// Rows as one block: centered across as a whole, standing on the last row.
function framed(rows: readonly string[]): string[] {
  const wide = Math.max(...rows.map(r => r.length))
  const left = ' '.repeat(Math.max(0, Math.floor((WIDTH - wide) / 2)))
  const lines = rows.map(r => (left + r).padEnd(WIDTH).slice(0, WIDTH))
  const blank = ' '.repeat(WIDTH)
  return [...Array<string>(Math.max(0, HEIGHT - lines.length)).fill(blank), ...lines].slice(-HEIGHT)
}

function critter(pet: Pet, eyes: string): string[] {
  const body: Body = BODIES[pet.species]
  const rows = body.rows.map(r => r.replace('1', eyes[0]!).replace('2', eyes[1]!))
  const hat = HATS[pet.hat]
  if (hat === '') {
    return framed(rows)
  }
  // The hat is anchored to the head: centered on its column, touching it. A hat wider than
  // the body's left side pushes the body right.
  const at = body.head - Math.floor(hat.length / 2)
  const push = ' '.repeat(Math.max(0, -at))
  const pushed = rows.map(r => push + r)
  const left = Math.max(0, at)
  if (body.isFlat) {
    const top = pushed[0]!.padEnd(left + hat.length)
    return framed([top.slice(0, left) + hat + top.slice(left + hat.length), ...pushed.slice(1)])
  }
  return framed([' '.repeat(left) + hat, ...pushed])
}

/** The critter's frames: eyes open, shut for a blink, happy for a pet, and glancing up, down, left and right. */
export function critterFrames(pet: Pet) {
  const body: Body = BODIES[pet.species]
  return {
    idle: critter(pet, EYES[pet.eyes]),
    blink: critter(pet, '--'),
    happy: critter(pet, '^^'),
    // Glances: both eyes change together, as `<.<` and `>.>` do in emoticons.
    up: critter(pet, '""'),
    down: critter(pet, 'vv'),
    left: critter(pet, '<<'),
    right: critter(pet, '>>'),
    // How many of the frame's rows, from the top, are the head (hat included).
    split: HEIGHT - (body.rows.length - (body.neck ?? 2)),
  }
}

/** The same frames as a one-line face: just the row its eyes are on, for where there is one row of room. */
export function faceFrames(pet: Pet) {
  const full = critterFrames(pet)
  const at = full.idle.findIndex((row, i) => row !== full.blink[i])
  const row = (frame: readonly string[]) => [frame[Math.max(0, at)]!]
  return {
    idle: row(full.idle),
    blink: row(full.blink),
    happy: row(full.happy),
    up: row(full.up),
    down: row(full.down),
    left: row(full.left),
    right: row(full.right),
    split: 1,
  }
}

/** The egg as a one-line face, in the order of eggFrames: whole, two cracks, open, peek. */
export function eggFaces(): string[][] {
  return ['(    )', '( /  )', '(/\/\)', '\/\/\/', '(o  o)'].map(face => framed([face]).slice(-1))
}

// One outline, eight markings. Each project keeps one, picked from its name;
// two projects may share one. The inside is 4 cells on the top row, 6 below.
const MARKS: readonly (readonly [string, string, string])[] = [
  [' .  ', ' .    ', '    . '], // speckled
  [' o  ', '    o ', ' o    '], // spotted
  ['    ', '~~~~~~', '      '], // striped
  ['    ', '      ', '======'], // banded
  ['  * ', ' *    ', '    * '], // starry
  ['    ', ' <><> ', '      '], // diamonds
  [' :: ', '      ', ' :  : '], // dotted
  ['    ', '  <3  ', '      '], // heart
]

const TOP = '   ,--.   '
const FOOT = '  \\____/  '
const JAGGED_LID = '  /\\/\\/\\  '
const JAGGED_CUP = ' |\\/\\/\\/| '

/** The egg for a project, 5 rows: the same name always gets the same markings. */
export function eggFor(name: string): string[] {
  const [top, mid, low] = MARKS[hash(name) % MARKS.length]!
  return [TOP, `  /${top}\\  `, ` |${mid}| `, ` |${low}| `, FOOT]
}

/**
 * The egg's frames, in the order the sprite walks them: whole, the first
 * click's crack, the second's, the lid lifting off, and eyes peeking out.
 */
export function eggFrames(name: string): string[][] {
  const [top, shoulder, , low] = eggFor(name) as [string, string, string, string, string]
  const blank = ' '.repeat(WIDTH)
  return [
    framed(eggFor(name)),
    framed([top, shoulder, ' | /\\/  | ', low, FOOT]),
    framed([top, shoulder, ' |/\\/\\/\\| ', low, FOOT]),
    framed([top, JAGGED_LID, blank, JAGGED_CUP, FOOT]),
    framed([top, JAGGED_LID, blank, '   o  o   ', JAGGED_CUP, FOOT]),
  ]
}
