import type { EngineInterface } from 'claude-code'

import { STRAY } from './seed'
import { readProse } from './typos'
import type { Typo } from './typos'

// What a critter remembers about its project: a small notebook in the mod's
// store on this machine. Short quotes cut from the prompts, the typos it
// laughed at, the project's own words, and a few counts. Never Claude's
// replies, tool output or whole prompts.
//
// The notebook dissolves by itself: a quote or a typo is gone a week after it
// was kept, and a word a month after it was last typed. Nothing has to be
// cleaned up. `/critter memory` shows it and `/critter forget` empties it.

const KEY = 'critterMemory'
const QUOTES = 24
const TYPOS = 10
const WORDS = 300
const JARGON_AT = 2 // an unknown word typed this often is the project's own, not a typo
const DAY = 24 * 60 * 60 * 1000
const QUOTE_DAYS = 7
const TYPO_DAYS = 7
const WORD_DAYS = 30

/** The notebook as the rest of the mod reads it: only what has not dissolved yet. */
export type Memory = {
  quotes: string[]
  typos: Typo[]
  /** Unknown words and how often each was typed. */
  words: Record<string, number>
  prompts: number
  pets: number
  laughs: number
}

// As the store keeps it: each thing with the time it was kept (`at`, ms).
type Kept = {
  quotes: { text: string; at: number }[]
  typos: (Typo & { at: number })[]
  words: Record<string, { n: number; at: number }>
  prompts: number
  pets: number
  laughs: number
}

/** A stored notebook with everything too old dropped. Takes the shapes of earlier versions in. */
function fresh(stored: unknown, now: number): Kept {
  const raw = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>
  const list = (value: unknown) => (Array.isArray(value) ? (value as unknown[]) : [])
  const at = (value: unknown) => (typeof (value as { at?: unknown })?.at === 'number' ? (value as { at: number }).at : now)
  const quotes = list(raw.quotes)
    .map(q => (typeof q === 'string' ? { text: q, at: now } : { text: String((q as { text?: unknown })?.text ?? ''), at: at(q) }))
    .filter(q => q.text !== '' && now - q.at < QUOTE_DAYS * DAY)
  const typos = list(raw.typos)
    .map(t => ({ ...(t as Typo), at: at(t) }))
    .filter(t => typeof t.word === 'string' && typeof t.meant === 'string' && now - t.at < TYPO_DAYS * DAY)
  const words: Kept['words'] = {}
  for (const [word, value] of Object.entries((raw.words ?? {}) as Record<string, unknown>)) {
    const kept = typeof value === 'number' ? { n: value, at: now } : { n: Number((value as { n?: unknown })?.n ?? 0), at: at(value) }
    if (kept.n > 0 && now - kept.at < WORD_DAYS * DAY) {
      words[word] = kept
    }
  }
  const count = (value: unknown) => (typeof value === 'number' ? value : 0)
  return { quotes, typos, words, prompts: count(raw.prompts), pets: count(raw.pets), laughs: count(raw.laughs) }
}

const view = (kept: Kept): Memory => ({
  quotes: kept.quotes.map(q => q.text),
  typos: kept.typos.map(({ word, meant }) => ({ word, meant })),
  words: Object.fromEntries(Object.entries(kept.words).map(([word, { n }]) => [word, n])),
  prompts: kept.prompts,
  pets: kept.pets,
  laughs: kept.laughs,
})

async function all($: EngineInterface): Promise<Record<string, unknown>> {
  const stored = await $.store.get(KEY)
  return stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {}
}

async function keptOf($: EngineInterface, project: string | undefined): Promise<Kept> {
  return fresh((await all($))[project ?? STRAY], await $.clock.now())
}

export async function memoryOf($: EngineInterface, project: string | undefined): Promise<Memory> {
  return view(await keptOf($, project))
}

async function save($: EngineInterface, project: string | undefined, kept: Kept) {
  await $.store.set(KEY, { ...(await all($)), [project ?? STRAY]: kept })
}

export async function forget($: EngineInterface, project: string | undefined) {
  const memories = { ...(await all($)) }
  delete memories[project ?? STRAY]
  await $.store.set(KEY, memories)
}

/** A short quote from a prompt: one clause of 3 to 9 words, or undefined if it holds none. */
export function quoteFrom(text: string, pick: number): string | undefined {
  if (text.trimStart().startsWith('/')) {
    return undefined // a command, not something said
  }
  const clauses = text
    .slice(0, 600)
    .replace(/```[\s\S]*?```|`[^`]*`/g, ' ')
    .split(/[.!?;,\n]+/)
    .map(c => c.trim().replace(/\s+/g, ' '))
    .filter(c => {
      const words = c.split(' ').length
      return words >= 3 && words <= 9 && c.length <= 60 && /^[\w' -]+$/.test(c)
    })
  return clauses.length === 0 ? undefined : clauses[pick % clauses.length]
}

/**
 * Takes a prompt in: maybe keeps a quote, learns the project's words, counts it.
 * Answers the typo it found, if any, and the memory as saved.
 */
export async function hear($: EngineInterface, project: string | undefined, text: string) {
  const now = await $.clock.now()
  const kept = await keptOf($, project)
  const jargon = new Set(Object.keys(kept.words).filter(w => kept.words[w]!.n >= JARGON_AT))
  const { typo, unknown } = readProse(text, jargon)

  const words = { ...kept.words }
  // A "typo" typed again and again is the project's word after all.
  for (const word of typo ? [...unknown, typo.word] : unknown) {
    words[word] = { n: (words[word]?.n ?? 0) + 1, at: now }
  }
  const most = Object.entries(words)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, WORDS)

  const quotes = [...kept.quotes]
  const quote = quoteFrom(text, kept.prompts)
  if (quote !== undefined && !quotes.some(q => q.text === quote)) {
    // Until the notebook is full every quote is kept; after that a new one takes an old one's place.
    if (quotes.length < QUOTES) {
      quotes.push({ text: quote, at: now })
    } else {
      quotes[kept.prompts % QUOTES] = { text: quote, at: now }
    }
  }

  const next: Kept = { ...kept, quotes, words: Object.fromEntries(most), prompts: kept.prompts + 1 }
  await save($, project, next)
  return { typo, memory: view(next) }
}

/** Notes a typo laughed at. */
export async function laughedAt($: EngineInterface, project: string | undefined, typo: Typo) {
  const kept = await keptOf($, project)
  const at = await $.clock.now()
  await save($, project, { ...kept, typos: [{ ...typo, at }, ...kept.typos].slice(0, TYPOS), laughs: kept.laughs + 1 })
}

/** The word is no typo after all: it counts as the project's own from now on. */
export async function learn($: EngineInterface, project: string | undefined, word: string) {
  const kept = await keptOf($, project)
  const at = await $.clock.now()
  await save($, project, { ...kept, words: { ...kept.words, [word]: { n: Math.max(JARGON_AT, kept.words[word]?.n ?? 0), at } } })
}

export async function petted($: EngineInterface, project: string | undefined) {
  const kept = await keptOf($, project)
  await save($, project, { ...kept, pets: kept.pets + 1 })
}
