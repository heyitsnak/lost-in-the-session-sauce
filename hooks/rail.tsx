import type { EngineInterface, On } from 'claude-code'

import { here } from './project'

// A colored rail down the left of Claude's replies, tool rows and command
// output, the engine's row beside it.
//
// Never on your own messages: wrapping their row moved the desktop's right-hand
// bubble to the left and narrowed it. They get a right-edge strip
// from the look instead (look.ts).

async function railed($: EngineInterface, e: any, next: any) {
  const row = await next(e)
  const { color } = await here($)
  const { Box } = $.ui.resolve(e) as any
  return (
    <Box flexDirection="row">
      <Box width={1} backgroundColor={color} />
      <Box flexGrow={1} flexShrink={1} paddingLeft={1}>
        {row}
      </Box>
    </Box>
  )
}

// One line per row kind: add or drop a line to change which rows get the rail.
export function rail(on: On) {
  on('ui.render', { component: 'AssistantMessage' }, railed)
  on('ui.render', { component: 'ToolUse' }, railed)
  on('ui.render', { component: 'ToolGroup' }, railed)
  on('ui.render', { component: 'ToolResult' }, railed)
  on('ui.render', { component: 'CommandOutput' }, railed)
}
