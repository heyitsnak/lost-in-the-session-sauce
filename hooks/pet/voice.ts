import type { PersonalityId, SpeciesId } from './species'

// What a critter says, by personality: when it hatches, when it is petted, and
// now and then when a prompt goes in. Canned lines; the typo laughs and the
// quotes said back come later, written by a model.

type Lines = { hello: readonly string[]; pet: readonly string[]; work: readonly string[] }

const LINES: Record<PersonalityId, Lines> = {
  hype: {
    hello: ["HI!! I'm {name}! this is the BEST project!"],
    pet: ['best. human. EVER.', 'YES. more of that!', 'you are crushing it!'],
    work: ['oh this prompt is a WINNER', 'go go go go go!', 'we are SO shipping this'],
  },
  zen: {
    hello: ['{name}. the shell was a good shell.'],
    pet: ['mmm. warm hands.', 'be the pet you wish to see.', 'peace.'],
    work: ['the code is the code.', 'breathe in. ship out.', 'no rush. no bugs.'],
  },
  worrier: {
    hello: ["oh! hi! I'm {name}. is everything ok??"],
    pet: ['ok ok ok. that helps.', 'is this allowed??', 'thank you. I needed that.'],
    work: ['did we save first??', 'what if it breaks?!', 'ok. ok. it might be fine.'],
  },
  shop: {
    hello: ['{name}, reporting for shift, boss.'],
    pet: ['measure twice, pet once.', "that's good work, boss.", 'break time already?'],
    work: ['on it, boss.', 'sweeping up after this one.', 'mind the sawdust.'],
  },
  deadpan: {
    hello: ['UNIT {name} ONLINE.'],
    pet: ['AFFECTION RECEIVED.', 'PET COUNT: +1.', 'THIS IS ACCEPTABLE.'],
    work: ['PROMPT LOGGED.', 'PROCESSING. PROBABLY.', 'STATUS: WATCHING.'],
  },
  drama: {
    hello: ['I, {name}, have ARRIVED. at last!'],
    pet: ['I shall never forget this.', 'at LAST, someone cares!', 'again! the crowd demands it!'],
    work: ['a new prompt?! the SUSPENSE.', 'this could change EVERYTHING.', 'I cannot watch. I am watching.'],
  },
  grump: {
    hello: ["{name}. I was sleeping in there."],
    pet: ['fine. once more. hrmph.', "don't tell anyone.", 'hrmph. acceptable.'],
    work: ['back in my day we typed it ourselves.', 'more work. hrmph.', 'wake me when it ships.'],
  },
  gremlin: {
    hello: ['heh. {name} is OUT. heh heh.'],
    pet: ['heh. again. AGAIN.', 'yesss. scritches.', 'now pet the delete key. heh.'],
    work: ['ooh. break something. heh.', 'force push? no? heh.', 'I touched nothing. heh.'],
  },
  snark: {
    hello: ["I'm {name}. try to keep up."],
    pet: ["don't make it weird.", 'wow. needy much?', 'fine. I allow it.'],
    work: ['bold prompt. we will see.', 'sure. THAT will work.', 'riveting stuff.'],
  },
}

// Who each personality is, for the model that writes its typo laughs and the quotes it says back.
export const ABOUT: Record<PersonalityId, { snark: number; about: string }> = {
  hype: { snark: 0, about: 'a relentlessly positive yes-man who thinks everything the developer does is brilliant' },
  zen: { snark: 1, about: 'calm and serene, speaks in short koans' },
  worrier: { snark: 1, about: 'anxious and fretful, asks worried questions' },
  shop: { snark: 2, about: 'a dry-witted wood shop hand who calls the developer boss' },
  deadpan: { snark: 2, about: 'a flat robotic voice that reports everything IN CAPS as a log line' },
  drama: { snark: 3, about: 'theatrical and scandalized, everything is a grand event' },
  grump: { snark: 3, about: 'a grumbling old-timer who says hrmph' },
  gremlin: { snark: 4, about: 'a mischievous gremlin who cackles heh heh' },
  snark: { snark: 5, about: 'witheringly sarcastic and unimpressed' },
}

// The sound each species makes, written out: it leads what the critter says.
const NOISES: Record<SpeciesId, readonly string[]> = {
  cat: ['*mrow*', '*purr*', '*mew*'],
  owl: ['*hoo*', '*hoot*', '*hoo hoo*'],
  bunny: ['*thump*', '*sniff sniff*', '*squeak*'],
  frog: ['*ribbit*', '*croak*', '*brrp*'],
  robot: ['*beep*', '*boop*', '*whirr*'],
  ghost: ['*oooo*', '*boo*', '*whoosh*'],
  crab: ['*click clack*', '*snip*', '*scuttle*'],
  octopus: ['*glub*', '*blub*', '*squish*'],
  duck: ['*quack*', '*honk*', '*quack quack*'],
  blob: ['*blorp*', '*gloop*', '*squelch*'],
  beaver: ['*chomp*', '*slap*', '*gnaw gnaw*'],
  termite: ['*munch*', '*crunch*', '*nibble*'],
}

/** Every sound of the species, for its idle noises. */
export function noisesOf(species: SpeciesId) {
  return NOISES[species] ?? ['*hm*']
}

/** The species' sound, the `n`th in turn. */
export function noise(species: SpeciesId, n: number) {
  const noises = NOISES[species] ?? ['*hm*']
  return noises[n % noises.length]!
}

/** A line of the personality's, the `n`th of its kind in turn. */
export function line(personality: PersonalityId, kind: keyof Lines, n: number, name: string) {
  const lines = (LINES[personality] ?? LINES.zen)[kind]
  return lines[n % lines.length]!.replace('{name}', name)
}

/** The text in a speech bubble drawn in characters, its tail at the right, every row one width. */
export function bubbleRows(text: string, width = 22): string[] {
  const lines: string[] = []
  let current = ''
  for (const word of text.split(' ')) {
    if (current !== '' && `${current} ${word}`.length > width) {
      lines.push(current)
      current = word
    } else {
      current = current === '' ? word : `${current} ${word}`
    }
  }
  if (current !== '') {
    lines.push(current)
  }
  const wide = Math.max(...lines.map(l => l.length))
  return [
    `.${'-'.repeat(wide + 2)}.`,
    ...lines.map(l => `| ${l.padEnd(wide)} |`),
    `'${'-'.repeat(Math.max(0, wide - 2))}  --'`,
    `${' '.repeat(wide)}\\|  `,
  ]
}
