import type { EngineInterface } from 'claude-code'

import { hash, shuffled, stream } from './random'
import { asPet, EYES_IDS, HAT_IDS, NAMES, PERSONALITY_IDS, SPECIES_IDS } from './species'
import type { EyesId, HatId, PersonalityId, Pet, SpeciesId } from './species'

// Which critter each project hatched, on this machine. Two rules:
//
// - No two alike. A new critter takes a species no project here holds yet.
//   Once every species is held, one comes back only with eyes, a hat and a
//   personality that all differ from every critter of that species here.
// - A reset egg hatches someone new. The critters a project let go count as
//   ones it still holds, so none of the last PAST comes back to it.
// - No two machines alike. The first hatch mints a random salt, and the salt
//   orders the species and the names, so another person's list differs.
//
// Two eggs hatched in the same few milliseconds in two sessions could still
// both save: the later save wins the store. Nobody clicks that fast.

const KEY = 'critters'

/** The key the sessions outside any project share. No folder can be named it. */
export const STRAY = '*'

/** How many critters a project has let go are kept, newest last: one of each species. */
const PAST = 12

export type Registry = { v: 1; salt: string; pets: Record<string, Pet>; past: Record<string, Pet[]> }

/** What the store holds, with unreadable critters left out; undefined before the first hatch. */
export async function registryOf($: EngineInterface): Promise<Registry | undefined> {
  const stored = (await $.store.get(KEY)) as Partial<Registry> | null | undefined
  if (!stored || typeof stored !== 'object' || typeof stored.salt !== 'string') {
    return undefined
  }
  const pets: Record<string, Pet> = {}
  for (const [project, value] of Object.entries(stored.pets ?? {})) {
    const pet = asPet(value)
    if (pet) {
      pets[project] = pet
    }
  }
  const past: Record<string, Pet[]> = {}
  for (const [project, list] of Object.entries(stored.past ?? {})) {
    past[project] = Array.isArray(list) ? list.map(asPet).filter(pet => pet !== undefined) : []
  }
  return { v: 1, salt: stored.salt, pets, past }
}

/** The project's critter, or undefined while it is still an egg. */
export async function petOf($: EngineInterface, project: string | undefined): Promise<Pet | undefined> {
  return (await registryOf($))?.pets[project ?? STRAY]
}

const count = <T>(list: readonly T[], item: T) => list.filter(x => x === item).length

/** The one of `options` used least in `used`; ties go to the first in `options`. */
function rarest<T>(options: readonly T[], used: readonly T[]): T | undefined {
  return [...options].sort((a, b) => count(used, a) - count(used, b))[0]
}

type Traits = Pick<Pet, 'species' | 'eyes' | 'hat' | 'personality'>

/**
 * The critter a project hatches next, given the ones already here and the ones
 * it had before. Pure: the same salt, critters and project always give the same
 * answer.
 */
export function assign(
  salt: string,
  pets: Readonly<Record<string, Pet>>,
  project: string,
  past: readonly Pet[] = [],
): Omit<Pet, 'hatchedAt'> {
  const here = Object.values(pets)
  const known = [...here, ...past]
  const random = stream(hash(`${salt}|${project}`))
  // The species held least come first, in this machine's own order: all twelve are used before one repeats.
  // Among equals, one this project has not had goes first.
  const held = here.map(p => p.species)
  const had = past.map(p => p.species)
  const species = shuffled(SPECIES_IDS, `${salt}|species`).sort(
    (a, b) => count(held, a) - count(held, b) || count(had, a) - count(had, b),
  )
  const eyesOrder = shuffled(EYES_IDS, `${salt}|eyes`)
  const hatOrder = shuffled(HAT_IDS, `${salt}|hats`)
  const personalityOrder = shuffled(PERSONALITY_IDS, `${salt}|personalities`)
  const isBare = random() < 0.4 // about two critters in five wear no hat

  let traits: Traits | undefined
  for (const s of species) {
    // Strong variation: each of the three must be new to this species.
    const kin = known.filter(p => p.species === s)
    const eyes = rarest(eyesOrder.filter(e => !kin.some(p => p.eyes === e)), here.map(p => p.eyes))
    const hats = hatOrder.filter(h => !kin.some(p => p.hat === h))
    const hat = isBare && hats.includes('none') ? 'none' : rarest(hats.filter(h => h !== 'none'), here.map(p => p.hat)) ?? hats[0]
    const personality = rarest(personalityOrder.filter(q => !kin.some(p => p.personality === q)), here.map(p => p.personality))
    if (eyes !== undefined && hat !== undefined && personality !== undefined) {
      traits = { species: s, eyes, hat, personality }
      break
    }
  }
  // Past 72 critters no species has a strong variation left: then any look no critter here has, else any at all.
  traits ??= fallback(species, eyesOrder, hatOrder, personalityOrder, known, random)

  const taken = new Set(known.map(p => p.name))
  const names = shuffled(NAMES[traits.species], `${salt}|names|${traits.species}`)
  const name = names.find(n => !taken.has(n)) ?? `${names[0]!} ${known.filter(p => p.species === traits.species).length + 1}`
  return { ...traits, name }
}

function fallback(
  species: readonly SpeciesId[],
  eyes: readonly EyesId[],
  hats: readonly HatId[],
  personalities: readonly PersonalityId[],
  here: readonly Pet[],
  random: () => number,
): Traits {
  const personality = personalities[Math.floor(random() * personalities.length)]!
  for (const s of species) {
    for (const e of eyes) {
      for (const h of hats) {
        if (!here.some(p => p.species === s && p.eyes === e && p.hat === h)) {
          return { species: s, eyes: e, hat: h, personality }
        }
      }
    }
  }
  return { species: species[0]!, eyes: eyes[0]!, hat: hats[0]!, personality }
}

/** Hatches the project's egg: its critter, new and saved, or the one it already has. */
export async function hatch($: EngineInterface, project: string | undefined): Promise<Pet> {
  const key = project ?? STRAY
  const now = await $.clock.now()
  const registry = (await registryOf($)) ?? { v: 1 as const, salt: `${crypto.randomUUID()}-${now}`, pets: {}, past: {} }
  const held = registry.pets[key]
  if (held) {
    return held
  }
  const pet: Pet = { ...assign(registry.salt, registry.pets, key, registry.past[key]), hatchedAt: new Date(now).toISOString() }
  await $.store.set(KEY, { ...registry, pets: { ...registry.pets, [key]: pet } })
  return pet
}

/**
 * Changes the hat of the project's critter. Refused with a reason when it has
 * not hatched, or when another critter of its species here wears that hat.
 */
export async function setHat($: EngineInterface, project: string | undefined, hat: HatId): Promise<Pet | string> {
  const key = project ?? STRAY
  const registry = await registryOf($)
  const held = registry?.pets[key]
  if (!registry || !held) {
    return 'Still an egg: hatch it first.'
  }
  const twin = Object.entries(registry.pets).find(([p, o]) => p !== key && o.species === held.species && o.hat === hat)
  if (twin && hat !== 'none') {
    return `${twin[1].name} (${twin[0]}) is a ${held.species} too and wears ${hat}. Pick another.`
  }
  const pet = { ...held, hat }
  await $.store.set(KEY, { ...registry, pets: { ...registry.pets, [key]: pet } })
  return pet
}

/** Puts the project's egg back: the critter it had, now let go, or undefined if it had none. */
export async function unhatch($: EngineInterface, project: string | undefined): Promise<Pet | undefined> {
  const key = project ?? STRAY
  const registry = await registryOf($)
  const held = registry?.pets[key]
  if (!registry || !held) {
    return undefined
  }
  const pets = { ...registry.pets }
  delete pets[key]
  const past = { ...registry.past, [key]: [...(registry.past[key] ?? []), held].slice(-PAST) }
  await $.store.set(KEY, { ...registry, pets, past })
  return held
}
