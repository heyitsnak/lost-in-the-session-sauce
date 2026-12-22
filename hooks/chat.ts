import type { EngineInterface } from 'claude-code'

// The project of a chat that stands in no project folder: a project page's own
// chat (the app's Projects) is a cloud session with no repository. Its name is
//
//   given   by the person, /sauce project <name>: kept in the store by session id
//   found   by asking the session's Projects tool, once, for the project it belongs to
//
// Only the name is read from that tool's answer, and only `given` is stored.

const GIVEN = 'chatProjects'
/** How many sessions' given names are kept: the last ones. */
const KEPT = 50
const TRIES = 3

let found: string | undefined
let tries = 0
let isAsking = false
let problem = 'not asked yet'

/** A name as this mod keys projects: one line, lowercase, no longer than a band can show. */
export function chatNameOf(text: string) {
  return text.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60)
}

async function givenNames($: EngineInterface) {
  const stored = await $.store.get(GIVEN)
  return stored && typeof stored === 'object' ? (stored as Record<string, string>) : {}
}

/** The name the person gave this session's project, if any. */
export async function givenProject($: EngineInterface) {
  const names = await givenNames($)
  return Object.keys(names).length === 0 ? undefined : names[await $.session.id()]
}

/** Gives this session's project a name, or takes it away with undefined. */
export async function giveProject($: EngineInterface, name: string | undefined) {
  const id = await $.session.id()
  const { [id]: _, ...rest } = await givenNames($)
  const kept = Object.entries(rest).slice(name === undefined ? -KEPT : 1 - KEPT)
  await $.store.set(GIVEN, Object.fromEntries(name === undefined ? kept : [...kept, [id, name]]))
}

/** The project the Projects tool named, once it has. */
export function foundProject() {
  return found
}

/** Why no project was found, for /sauce. */
export function chatProblem() {
  return problem
}

/** Asks the Projects tool for this chat's project, up to three times. Resolves true once, when it has just been found. */
export async function findProject($: EngineInterface) {
  if (found !== undefined || isAsking || tries >= TRIES) {
    return false
  }
  isAsking = true
  tries += 1
  try {
    if (!(await $.tool.list()).some(t => t.name === 'Projects')) {
      problem = 'this chat has no Projects tool'
      return false
    }
    const answer = await $.tool.call({ tool: 'Projects', method: 'project_info' })
    const info = answer.result as { name?: unknown } | undefined
    const name = typeof info?.name === 'string' ? chatNameOf(info.name) : ''
    if (answer.deny !== undefined || name === '') {
      problem = 'the Projects tool gave no name'
      return false
    }
    found = name
    return true
  } catch (error) {
    problem = 'the Projects tool failed'
    await $.ui.log(`chat project: ${String(error)}`, { to: 'debug' })
    return false
  } finally {
    isAsking = false
  }
}
