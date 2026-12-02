import type { EngineInterface, On } from 'claude-code'

import { loadedInfo } from './commands'
import { showLook } from './look'
import { colorFor, colorsOf, EMOJI, emojiOf, GRAY, HEX, type ProjectMap, projectNow, saveColors } from './project'

// set_project_color: the tool Claude changes a project's color with. One
// project (`project` + `color`), several (`colors`), or nothing to read the map back.

const TOOL = 'mcp__lost-in-the-session-sauce__set_project_color'

type Input = {
  project?: string
  color?: string
  colors?: ProjectMap
}

async function setColor($: EngineInterface, input: Input) {
  const colorChanges: ProjectMap = { ...(input.colors ?? {}) }
  if (input.color !== undefined) {
    const project = input.project ?? (await projectNow($))
    if (!project) {
      return { deny: 'This session is not inside a GitHub/<project> folder: name the project.' }
    }
    colorChanges[project] = input.color
  }

  // "none" forgets a color, so the project gets the next unused one again.
  const colors = { ...(await colorsOf($)) }
  for (const [project, color] of Object.entries(colorChanges)) {
    const key = project.toLowerCase()
    if (color === 'none') {
      delete colors[key]
    } else if (HEX.test(color)) {
      colors[key] = color.toUpperCase()
    } else {
      return { deny: `"${color}" for ${project} is not a #RRGGBB color or "none".` }
    }
  }

  if (Object.keys(colorChanges).length > 0) {
    await saveColors($, colors)
    await showLook($) // the look is drawn in the color, so a new color sets it again
    $.ui.invalidate('ui.render')
  }

  // A plugin tool's result is a string (an object fails the call's output check).
  const project = await projectNow($)
  const color = project ? colorFor(colors, project) : GRAY
  return {
    result: JSON.stringify({
      here: { project: project ?? null, color, emoji: emojiOf(color) },
      colors,
      emojis: Object.fromEntries(Object.entries(colors).map(([p, c]) => [p, emojiOf(c)])),
      palette: EMOJI,
      // Which code answered: its version and when it loaded (a reload after a save moves it).
      loaded: loadedInfo() ?? null,
    }),
  }
}

/** Registers the tool; resolves false instead of throwing, so a refusal never takes other work down. */
export async function offerTool($: EngineInterface) {
  try {
    await $.tool.register({
      name: 'set_project_color',
      description:
        'Sets the color the lost-in-the-session-sauce mod draws a project in, in every session of that project: the band above the prompt and the look. ' +
        'The project is the folder right after GitHub in the session path. A project with no color gets the next palette color no other project uses; colors are meant to be unique, so pick one no other project has. ' +
        "`project` + `color` sets one project (leave `project` out for this session's project); `colors` sets several at once as {project: value}. " +
        'A color is #RRGGBB, or "none" to forget it so the project gets the next unused color. ' +
        "With no input it changes nothing. Returns `here` (this session's project, color and title emoji), the color map, each project's emoji and the palette.",
      inputSchema: {
        type: 'object',
        properties: {
          project: { type: 'string', description: "Project folder name; defaults to this session's project." },
          color: { type: 'string', description: '#RRGGBB, or "none".' },
          colors: { type: 'object', additionalProperties: { type: 'string' }, description: '{project: "#RRGGBB" | "none"}' },
        },
      },
    })
    return true
  } catch {
    return false
  }
}

export function tool(on: On) {
  on('tool.call', { tool: TOOL }, ($, e) => setColor($, e as Input)).catch(() => ({
    deny: 'lost-in-the-session-sauce could not save the change.',
  }))
}
