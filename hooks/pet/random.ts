// Repeatable randomness for the pet: the same text always gives the same
// numbers, so a machine's salt always gives the same order of critters.

/** A 32-bit number from a text. */
export function hash(text: string) {
  let h = 5381
  for (const ch of text) {
    h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0
  }
  return h
}

/** A stream of numbers from 0 up to 1, the same for the same seed (mulberry32). */
export function stream(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The list in the order `key` puts it in: one key, one order. */
export function shuffled<T>(list: readonly T[], key: string): T[] {
  const out = [...list]
  const random = stream(hash(key))
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const held = out[i]!
    out[i] = out[j]!
    out[j] = held
  }
  return out
}
