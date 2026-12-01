import { WORDS } from './words'

// Finds a typo in a prompt with no model call: a word nobody knows that is one
// slip away from a word everybody knows. "Knows" is the common-words list plus
// the words this project keeps typing (its jargon). It misses plenty and it
// can cry wolf, so whoever laughs gets the last say (the model that writes the
// laugh may answer that it is no typo).

const RANK = new Map(WORDS.split(' ').map((word, i) => [word, i] as const))
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const ENDINGS = ['s', 'es', 'ed', 'ing', 'ly', 'er', 'ers', "'s", 'd', 'y', 'ies', 'al', 'able', 'ness', 'ment']
const DROPS_E = ['ing', 'ed', 'er', 'ers', 'able', 'y']
const MIN = 5 // shorter words are too close to each other to judge

/** Whether the word is known as it stands, or as a known word with a common ending. */
export function isKnown(word: string, jargon: ReadonlySet<string>) {
  if (RANK.has(word) || jargon.has(word)) {
    return true
  }
  return ENDINGS.some(end => {
    if (!word.endsWith(end) || word.length - end.length < 3) {
      return false
    }
    const stem = word.slice(0, -end.length)
    // A stem ending in one `e` drops it before these endings: `typeing` is no word, `seeing` is.
    const mustDropE = DROPS_E.includes(end) && /[^eoy]e$/.test(stem)
    // run -> running, make -> making, try -> tries
    const stems = [`${stem}e`, `${stem}y`, stem.slice(0, -1), ...(mustDropE ? [] : [stem])]
    return stems.some(s => RANK.has(s) || jargon.has(s))
  })
}

// Every word one slip from `word`: a letter dropped, doubled or added, swapped with its neighbor, or wrong.
function slips(word: string): string[] {
  const out: string[] = []
  for (let i = 0; i <= word.length; i += 1) {
    const head = word.slice(0, i)
    const tail = word.slice(i)
    if (tail !== '') {
      out.push(head + tail.slice(1))
      if (tail.length > 1) {
        out.push(head + tail[1]! + tail[0]! + tail.slice(2))
      }
    }
    for (const letter of LETTERS) {
      out.push(head + letter + tail)
      if (tail !== '') {
        out.push(head + letter + tail.slice(1))
      }
    }
  }
  return out
}

/** The common word a misspelling most likely meant, or undefined if none is one slip away. */
export function meantBy(word: string): string | undefined {
  let best: string | undefined
  for (const candidate of slips(word)) {
    const rank = RANK.get(candidate)
    if (rank !== undefined && candidate.length >= MIN - 1 && (best === undefined || rank < RANK.get(best)!)) {
      best = candidate
    }
  }
  return best
}

/** The plain lowercase words of a prompt worth judging: no code, paths, names, numbers or shouting. */
export function wordsOf(text: string): string[] {
  const prose = text
    .slice(0, 2000)
    .replace(/```[\s\S]*?```|`[^`]*`/g, ' ') // code
    .replace(/\S*[\\/@#:=_<>{}()[\]\d.]\S*/g, ' ') // paths, urls, identifiers, numbers
  return prose.split(/[^A-Za-z']+/).filter(w => /^[a-z]+$/.test(w))
}

export type Typo = { word: string; meant: string }

/** The first typo in the text, and the words it holds that nobody knows (jargon in the making). */
export function readProse(text: string, jargon: ReadonlySet<string>): { typo: Typo | undefined; unknown: string[] } {
  let typo: Typo | undefined
  const unknown: string[] = []
  for (const word of new Set(wordsOf(text))) {
    if (word.length < MIN || isKnown(word, jargon)) {
      continue
    }
    const meant = typo === undefined ? meantBy(word) : undefined
    if (meant !== undefined) {
      typo = { word, meant }
    } else {
      unknown.push(word)
    }
  }
  return { typo, unknown }
}
