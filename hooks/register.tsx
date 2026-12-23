import type { EngineInterface, Register } from 'claude-code'

import { band } from './band'
import { beside, checkSupport, heardPrompt } from './beside'
import { findProject } from './chat'
import { commands, commandsLeft, noteLoad, offerCommands } from './commands'
import { showLook } from './look'
import { panes, startPanes } from './panes'
import { claim, isCloud, projectNow } from './project'
import { rail } from './rail'
import { offerTool, tool } from './tool'

// lost-in-the-session-sauce: one color per project on every session. Each part is its own
// file; this one only wires them together.
//
//   project.ts     which project a session is in, its color, the palette
//   chat.ts        the project of a cloud chat in no project folder (a project page's)
//   paint.ts       color math the band and the look share
//   band.tsx       the band above the prompt, with the context meter
//   rail.tsx       the rail down Claude's replies and tool rows
//   look.ts        the session's theme: message tint, tool cards, the project's chord
//   panes.tsx      /panes: each split pane's own color behind it (panes-shader.ts draws it)
//   weather.ts     /weather: the snow, rain, leaves or pollen over that backdrop
//   commands.ts    /look, /weather, /next-color, /project-color, /sauce, /refresh-color
//   tool.ts        set_project_color, how Claude changes a project's color

/** In a cloud chat in no project folder, finds the project it belongs to and draws in its color. Never awaited: nothing waits for it. */
async function nameChat($: EngineInterface) {
  if ((await isCloud($)) && (await projectNow($)) === undefined && (await findProject($))) {
    await claim($)
    await showLook($)
    $.ui.invalidate('ui.render')
  }
}

export const register: Register = on => {
  let hasTool = false

  // Runs at a session's start, and again after each reload of this code.
  on('session.start', async ($, e, next) => {
    await noteLoad($).catch(() => undefined)
    await claim($).catch(() => undefined)
    await showLook($).catch(() => undefined)
    await startPanes($).catch(() => undefined)
    await checkSupport($).catch(() => undefined)
    $.ui.invalidate('ui.render') // a reload redraws the band with the new code
    await offerCommands($, false).catch(() => undefined)
    // Last: on desktop the register can fail at start; prompt.submit retries.
    hasTool = await offerTool($)
    void nameChat($).catch(() => undefined)
    return next(e)
  })

  // The desktop app can join after the start: /panes, which needs it, starts then.
  on('session.attach', { surface: 'desktop' }, async ($, e, next) => {
    const joined = await next(e)
    await showLook($).catch(() => undefined)
    await startPanes($).catch(() => undefined)
    return joined
  })

  // A session can move folders mid-way: claim the new project's color, show
  // its look, and offer what the start could not register.
  on('prompt.submit', async ($, e, next) => {
    await claim($).catch(() => undefined)
    await showLook($).catch(() => undefined)
    await startPanes($).catch(() => undefined)
    void nameChat($).catch(() => undefined)
    await heardPrompt($, e.text).catch(() => undefined)
    if (commandsLeft()) {
      await offerCommands($, true).catch(() => undefined)
    }
    if (!hasTool) {
      hasTool = await offerTool($)
    }
    return next(e)
  }).catch(($, e, next) => next(e)) // a failed save never holds up the prompt

  band(on)
  try {
    beside(on)
  } catch {
    // A build that does not know the critter's spot keeps the band, the rail and the look.
  }
  rail(on)
  panes(on)
  commands(on)
  tool(on)
}
