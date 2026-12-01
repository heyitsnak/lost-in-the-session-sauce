import type { ClientModule, ClientSurface } from 'claude-code'

// The critter's surface module: it draws the egg or the critter and handles
// the clicks, on the drawing thread. It has no `$` and imports no code, so
// every frame comes in as props, and a hatch goes out as a post to the hooks.
//
// An egg wobbles now and then. A click cracks it, a second cracks it more, and
// a third within CLICK_WINDOW hatches it: the lid lifts, eyes peek out, and the
// critter stands there, blinking now and then. Cracks heal if the clicks stop.
//
// A critter moves in short scripted actions, mixed into a loop that mostly rests (as the
// terminal pets that came before it do): a glance up, down, left or right (both eyes change
// together), a head turn, a head bob (a quarter row slipped in under the head) and a small jump
// (a quarter row under the whole critter). While Claude works it turns up-left toward the
// transcript, its eyes go between it and up, and it nods along.

export type SpriteProps = {
  /** The project's color. */
  color: string
  /** The egg's frames: whole, crack 1, crack 2, lid off, peek. */
  egg: string[][]
  /** The critter's frames once it has hatched; null while it is an egg. */
  pet: {
    idle: string[]
    blink: string[]
    happy: string[]
    up: string[]
    down: string[]
    left: string[]
    right: string[]
    /** How many rows, from the top, are the head. */
    split: number
  } | null
  /** Whether Claude is working: the critter follows the work. */
  isWorking: boolean
  /** Spreads the timing out, so the panes don't move in step. */
  seed: number
}

type Eyes = 'idle' | 'up' | 'down' | 'left' | 'right'

// One beat of an action: a pose held for some ticks. What a step leaves out is at rest.
type Step = { eyes?: Eyes; turn?: number; lift?: number; ticks: number }

// The action sets. An idle critter does one now and then, picked at random.
const ACTIONS: readonly (readonly Step[])[] = [
  [{ eyes: 'left', ticks: 8 }],
  [{ eyes: 'right', ticks: 8 }],
  [{ eyes: 'up', ticks: 8 }],
  [{ eyes: 'down', ticks: 8 }],
  [{ eyes: 'left', ticks: 5 }, { eyes: 'right', ticks: 5 }], // a look around
  [{ turn: -1, eyes: 'left', ticks: 12 }], // head turn left
  [{ turn: 1, eyes: 'right', ticks: 12 }], // head turn right
  [{ lift: 1, ticks: 3 }, { ticks: 2 }, { lift: 1, ticks: 3 }], // head bob
  [{ lift: 2, ticks: 3 }, { ticks: 2 }, { lift: 2, ticks: 3 }], // small jump
]

// While Claude works: head turned left toward the transcript, eyes going between it and up,
// and a nod along. Never down: nothing happens below it to look at.
const WORK: readonly Step[] = [
  { turn: -1, eyes: 'left', ticks: 9 },
  { turn: -1, eyes: 'up', ticks: 9 },
  { turn: -1, eyes: 'left', ticks: 5 },
  { turn: -1, eyes: 'left', lift: 1, ticks: 4 },
  { turn: -1, eyes: 'left', ticks: 2 },
]

const REST = { eyes: 'idle', turn: 0, lift: 0 } as const

type SpriteState = {
  phase: 'egg' | 'hatching' | 'pet'
  /** Which egg frame shows. */
  frame: number
  /** The egg's lean, in cells: -1 left, 1 right. */
  shift: number
  isBlinking: boolean
  /** Petted just now: happy eyes and hearts. `beat` moves the hearts. */
  isHappy: boolean
  beat: number
  /** Asleep: the window lost the focus a while ago. */
  isAsleep: boolean
  /** Its pose just now: where the eyes look, which way the head is turned (-1 left, 1 right), and the lift (1 a head bob, 2 a jump). */
  eyes: Eyes
  turn: number
  lift: number
  /** Whether the props held a critter at the last draw. */
  hadPet: boolean
}

const TICK = 100 // ms
const CLICK_WINDOW = 12 // ticks: three clicks within 1.2 s
const LID_OFF = 3
const PEEK = 4
const WOBBLE = [-1, 1, -1, 0]
const PET_FLIPS = 4 // turns of the pointer, back and forth, that make a pet
const PET_WINDOW = 15 // ticks the turns must fall within
const HAPPY = 16 // ticks the happy face stays
const NOD_OFF = 50 // ticks out of focus before it sleeps
const LIFT = 0.25 // rows a head bob or a jump rises
const GIVE_UP = 40 // ticks a hatch waits for its critter before the egg comes back

// The newest props of each instance, for its timers: they outlive the call that started them.
const latest = new WeakMap<object, SpriteProps>()

function start(surface: ClientSurface<SpriteState>, seed: number) {
  let t = 0
  let clicks: number[] = []
  let hatchAt = 0
  let wobble = -1 // the wobble's step, -1 while still
  let blinkEnd = 0
  let happyEnd = 0
  let unfocused = 0
  let lastX: number | undefined
  let heading = 0
  let flips: number[] = []
  let queue: Step[] = [] // the action under way, its current step first
  let stepEnd = 0
  let rng = seed >>> 0 || 1
  const between = (low: number, high: number) => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
    return low + Math.floor((rng / 4294967296) * (high - low + 1))
  }
  let nextWobble = between(20, 44)
  let nextBlink = between(25, 65)
  let nextAct = between(30, 80)

  const set = (patch: Partial<SpriteState>) => {
    const s = surface.state
    if (s !== undefined) {
      surface.setState({ ...s, ...patch })
    }
  }

  surface.every(TICK, () => {
    t += 1
    if (surface.isWindowFocused) {
      unfocused = 0
    }
    const s = surface.state
    if (s === undefined) {
      return
    }
    // Nothing moves by itself in a window nobody looks at. A person who asked for less motion
    // gets no wobble, but still a blink: two characters.
    const isAwake = surface.isWindowFocused
    const canWobble = isAwake && !surface.isMotionReduced

    if (s.phase === 'egg') {
      if (s.frame > 0 && t - (clicks.at(-1) ?? 0) > CLICK_WINDOW) {
        clicks = []
        set({ frame: 0 })
      } else if (wobble >= 0) {
        wobble += 1
        if (wobble >= WOBBLE.length) {
          wobble = -1
          nextWobble = t + between(26, 44)
        } else {
          set({ shift: WOBBLE[wobble] })
        }
      } else if (canWobble && s.frame === 0 && t >= nextWobble) {
        wobble = 0
        set({ shift: WOBBLE[0] })
      }
    } else if (s.phase === 'hatching') {
      const step = t - hatchAt
      if (step === 3) {
        set({ frame: PEEK })
      } else if (step >= 7 && latest.get(surface)?.pet) {
        nextBlink = t + between(15, 30)
        set({ phase: 'pet', frame: 0, isBlinking: false })
      } else if (step > GIVE_UP) {
        set({ phase: 'egg', frame: 0 }) // the hooks never answered with a critter
      }
    } else if (!surface.isWindowFocused || s.isAsleep) {
      // Out of focus for a while, it sleeps; back in focus, it wakes.
      unfocused += surface.isWindowFocused ? 0 : 1
      if (s.isAsleep && surface.isWindowFocused) {
        nextBlink = t + between(10, 30)
        set({ isAsleep: false, beat: 0 })
      } else if (!s.isAsleep && unfocused >= NOD_OFF) {
        queue = []
        set({ isAsleep: true, isHappy: false, isBlinking: false, ...REST, beat: 0 })
      } else if (s.isAsleep && !surface.isMotionReduced && t % 10 === 0) {
        set({ beat: s.beat + 1 })
      }
    } else if (s.isHappy) {
      if (t >= happyEnd) {
        set({ isHappy: false, beat: 0 })
      } else if (t % 3 === 0) {
        // A pet's jump is two hops, each a beat long (0.3 s), so it can be seen.
        const beat = s.beat + 1
        set({ beat, lift: beat === 2 ? 2 : 0 })
      }
    } else if (s.isBlinking) {
      if (t >= blinkEnd) {
        nextBlink = t + between(25, 65)
        set({ isBlinking: false })
      }
    } else if (isAwake && t >= nextBlink) {
      blinkEnd = t + 2
      set({ isBlinking: true })
    } else if (queue.length > 0) {
      // An action under way: on to its next step, or back to rest.
      if (t >= stepEnd) {
        queue = queue.slice(1)
        const step = queue[0]
        if (step === undefined) {
          nextAct = t + between(40, 100)
          set(REST)
        } else {
          stepEnd = t + step.ticks
          set({ ...REST, ...step })
        }
      }
    } else if (latest.get(surface)?.isWorking === true || (isAwake && t >= nextAct)) {
      // These run under reduced motion too, as the blink does: they are small, and they are the critter.
      const isWorking = latest.get(surface)?.isWorking === true
      queue = [...(isWorking ? WORK : ACTIONS[between(0, ACTIONS.length - 1)]!)]
      const step = queue[0]!
      stepEnd = t + step.ticks
      set({ ...REST, ...step })
    }
  })

  surface.onPointer(e => {
    const now = surface.state
    if (now?.phase === 'pet') {
      // A pet: a click on the critter, or the pointer rubbed back and forth over it with no button held.
      const pet = () => {
        flips = []
        happyEnd = t + HAPPY
        queue = []
        set({ isHappy: true, isBlinking: false, beat: 0, ...REST, lift: 2 })
        surface.post({ type: 'pet' })
      }
      if (e.type === 'down' && (e.button === undefined || e.button === 'left')) {
        if (!now.isHappy) {
          pet()
        }
      } else if (e.type === 'leave') {
        lastX = undefined
        flips = []
      } else if (e.type === 'move' && e.button === undefined) {
        const x = e.fine?.x ?? e.x
        const way = lastX === undefined ? 0 : Math.sign(x - lastX)
        lastX = x
        if (way !== 0 && way !== heading) {
          heading = way
          flips = [...flips.filter(f => t - f <= PET_WINDOW), t]
          if (flips.length >= PET_FLIPS && !now.isHappy) {
            pet()
          }
        }
      }
      return
    }
    if (e.type !== 'down' || (e.button !== undefined && e.button !== 'left')) {
      return
    }
    const s = surface.state
    if (s === undefined || s.phase !== 'egg') {
      return
    }
    clicks = clicks.filter(c => t - c <= CLICK_WINDOW)
    clicks.push(t)
    wobble = -1
    if (clicks.length < 3) {
      set({ frame: clicks.length, shift: 0 })
      return
    }
    clicks = []
    hatchAt = t
    set({ phase: 'hatching', frame: LID_OFF, shift: 0 })
    surface.post({ type: 'hatch' })
  })
}

const lean = (row: string, shift: number) => (shift < 0 ? `${row.slice(1)} ` : shift > 0 ? ` ${row.slice(0, -1)}` : row)

// Hearts over a petted critter: `<3` wherever the top rows are empty, moving with the beat.
const HEARTS = [
  [0, 1],
  [0, 7],
  [1, 0],
  [1, 8],
] as const

function hearts(rows: readonly string[], beat: number): string[] {
  const out = [...rows]
  for (const i of [beat % HEARTS.length, (beat + 2) % HEARTS.length]) {
    const [y, x] = HEARTS[i]!
    const row = out[y]
    if (row !== undefined && row.slice(x, x + 2) === '  ') {
      out[y] = `${row.slice(0, x)}<3${row.slice(x + 2)}`
    }
  }
  return out
}

// A sleeping critter: eyes shut, and a `z` drifting up its right side where there is room.
function snores(rows: readonly string[], beat: number): string[] {
  const out = [...rows]
  const y = Math.max(0, Math.min(rows.length - 1, 1 - (beat % 2)))
  const x = 8 + (beat % 2)
  const row = out[y]
  if (row !== undefined && row[x] === ' ') {
    out[y] = `${row.slice(0, x)}${beat % 2 === 0 ? 'z' : 'Z'}${row.slice(x + 1)}`
  }
  return out
}

const Sprite: ClientModule<SpriteProps, SpriteState> = (props, surface) => {
  // A hot reload keeps the instance's state but drops its timers and listener: this copy
  // of the module has not seen the surface, so it starts them again.
  const isNew = !latest.has(surface)
  latest.set(surface, props)
  const hasPet = props.pet !== null
  let s = surface.state
  if (s === undefined || isNew) {
    s = { phase: hasPet ? 'pet' : 'egg', frame: 0, shift: 0, isBlinking: false, isHappy: false, beat: 0, isAsleep: false, ...REST, hadPet: hasPet }
    surface.setState(s)
    start(surface, props.seed)
  } else if (s.hadPet !== hasPet) {
    // The props changed under it: hatched from somewhere else (another pane, /critter hatch), or put back.
    s = { ...s, hadPet: hasPet }
    if (hasPet && s.phase === 'egg') {
      s = { ...s, phase: 'pet', frame: 0, shift: 0 }
    } else if (!hasPet) {
      s = { ...s, phase: 'egg', frame: 0, shift: 0, isBlinking: false, isHappy: false, ...REST }
    }
    surface.setState(s)
  }

  const { Box, Text } = surface.elements
  const shift = s.shift
  const pet = s.phase === 'pet' ? props.pet : null
  const frame =
    pet === null
      ? (props.egg[s.frame] ?? props.egg[0] ?? []).map(row => lean(row, shift))
      : s.isAsleep
        ? snores(pet.blink, s.beat)
        : s.isHappy
          ? hearts(pet.happy, s.beat)
          : s.isBlinking
            ? pet.blink
            : pet[s.eyes]
  // The head turns by a cell; the body stays.
  const split = pet === null ? frame.length : pet.split
  const turn = pet === null ? 0 : s.turn
  const rows = frame.map((row, i) => (i < split ? lean(row, turn) : row))
  // Each row in a box one row high: the desktop gives a row of only spaces no height.
  const drawn = (row: string) => (
    <Box height={1}>
      <Text color={props.color}>{row}</Text>
    </Box>
  )
  const lift = pet === null ? 0 : s.lift
  if (lift === 0) {
    return <Box flexDirection="column">{rows.map(drawn)}</Box>
  }
  // A lift raises the head (a bob) or the whole critter (a jump) by LIFT of a row. The desktop
  // gives a box a quarter row high no height, so the
  // head and the body are each placed by an offset, which it draws to part of a cell.
  const group = (part: string[], top: number) => (
    <Box position="absolute" top={top} left={0} flexDirection="column">
      {part.map(drawn)}
    </Box>
  )
  return (
    <Box height={frame.length} width={frame[0]?.length ?? 0}>
      {group(rows.slice(0, split), -LIFT)}
      {group(rows.slice(split), split - (lift === 2 ? LIFT : 0))}
    </Box>
  )
}

export default Sprite
