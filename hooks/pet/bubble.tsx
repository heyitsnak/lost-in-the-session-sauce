import type { ClientModule } from 'claude-code'

// The critter's speech bubble: it shows the rows it is handed, then hides by
// itself. A new `n` is a new thing said; the same `n` again stays hidden.
// With nothing to say it makes an idle noise now and then: a small bubble with
// just its species' sound, at random, as the sprite blinks at random.

export type BubbleProps = {
  color: string
  /** The bubble, drawn in characters; empty for nothing said. */
  rows: string[]
  /** Counts the things said, so the same words twice still show twice. */
  n: number
  /** How long it shows, in ms. */
  ms: number
  /** A small bubble for each idle noise; empty while it is an egg. */
  idle: string[][]
  /** Spreads the idle noises out, so the panes don't sound off in step. */
  seed: number
}

type BubbleState = { n: number; isShown: boolean; noise: number }

const TICK = 100
const NOISE_FOR = 22 // ticks an idle noise shows
const QUIET = [450, 1500] as const // ticks between idle noises: 45 s to 2.5 min

type Clock = { t: number; hideAt: number; nextNoise: number; rng: number }

// Each instance's clock and newest props, for its timer.
const clocks = new WeakMap<object, Clock>()
const latest = new WeakMap<object, BubbleProps>()

const Bubble: ClientModule<BubbleProps, BubbleState> = (props, surface) => {
  latest.set(surface, props)
  let clock = clocks.get(surface)
  let s = surface.state
  // A state without a clock is a hot reload: the timer is gone, so it starts again.
  if (s === undefined || clock === undefined) {
    const mine: Clock = { t: 0, hideAt: 0, nextNoise: 0, rng: (props.seed ^ 0x9e3779b9) >>> 0 || 1 }
    const wait = () => {
      mine.rng = (Math.imul(mine.rng, 1664525) + 1013904223) >>> 0
      return QUIET[0] + Math.floor((mine.rng / 4294967296) * (QUIET[1] - QUIET[0]))
    }
    mine.nextNoise = wait()
    clock = mine
    clocks.set(surface, mine)
    s = { n: props.n, isShown: false, noise: -1 } // what was said before this pane opened stays unsaid
    surface.setState(s)
    surface.every(TICK, () => {
      mine.t += 1
      const now = surface.state
      if (now === undefined) {
        return
      }
      if (now.isShown) {
        if (mine.t >= mine.hideAt) {
          mine.nextNoise = mine.t + wait()
          surface.setState({ ...now, isShown: false, noise: -1 })
        }
      } else if (mine.t >= mine.nextNoise) {
        const noises = latest.get(surface)?.idle ?? []
        mine.nextNoise = mine.t + wait()
        if (noises.length > 0 && surface.isWindowFocused) {
          mine.hideAt = mine.t + NOISE_FOR
          surface.setState({ ...now, isShown: true, noise: mine.rng % noises.length })
        }
      }
    })
  } else if (s.n !== props.n) {
    clock.hideAt = clock.t + Math.ceil(props.ms / TICK)
    s = { n: props.n, isShown: props.rows.length > 0, noise: -1 }
    surface.setState(s)
  }

  const { Box, Text } = surface.elements
  const rows = !s.isShown ? [] : s.noise >= 0 ? (props.idle[s.noise] ?? []) : props.rows
  return (
    <Box flexDirection="column">
      {rows.map(row => (
        <Text color={props.color}>{row}</Text>
      ))}
    </Box>
  )
}

export default Bubble
