import type { EngineInterface, On } from 'claude-code'

import { esc, FONT, shade } from './paint'
import { here } from './project'

// The band above the prompt: on surfaces that draw Svg, a dark shade of the
// color, a round badge with the first letter, the name, an underline fading
// out, and the context meter at the right end. The terminal has no Svg and
// keeps a flat band of the color.

const BAND_H = 22
const METER_W = 130

/** Drawn 2400 wide and cropped to the band, so the text keeps its size at any width. */
function badgeBand(name: string, color: string) {
  const dark = shade(color)
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='2400' height='${BAND_H}' viewBox='0 0 2400 ${BAND_H}' preserveAspectRatio='xMinYMid slice'>` +
    `<defs><linearGradient id='u' x1='0' x2='250' gradientUnits='userSpaceOnUse'><stop offset='0' stop-color='${color}'/><stop offset='1' stop-color='${color}' stop-opacity='0'/></linearGradient></defs>` +
    `<rect width='2400' height='${BAND_H}' fill='${dark}'/>` +
    `<rect y='${BAND_H - 3}' width='2400' height='3' fill='url(#u)'/>` +
    `<circle cx='14' cy='10' r='8' fill='${color}'/>` +
    `<text x='14' y='14' text-anchor='middle' ${FONT} font-size='11' font-weight='800' fill='${dark}'>${esc(name.slice(0, 1))}</text>` +
    `<text x='30' y='14' ${FONT} font-size='12' font-weight='700' letter-spacing='1.5' fill='${color}'>${esc(name)}</text>` +
    `</svg>`
  )
}

/** CTX, a track filled in the project's color, and the percent. Fixed width, so it never crops. */
function meter(percent: number, color: string) {
  const track = 56
  const fill = Math.round((track * percent) / 100)
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${METER_W}' height='${BAND_H}' viewBox='0 0 ${METER_W} ${BAND_H}'>` +
    `<rect width='${METER_W}' height='${BAND_H}' fill='${shade(color)}'/>` +
    `<text x='6' y='14' ${FONT} font-size='10' font-weight='700' letter-spacing='1' fill='${color}' fill-opacity='0.75'>CTX</text>` +
    `<rect x='34' y='7' width='${track}' height='6' rx='3' fill='${color}' fill-opacity='0.25'/>` +
    `<rect x='34' y='7' width='${fill}' height='6' rx='3' fill='${color}'/>` +
    `<text x='${METER_W - 6}' y='14' text-anchor='end' ${FONT} font-size='11' font-weight='700' fill='${color}'>${percent}%</text>` +
    `</svg>`
  )
}

/** The context window's fill as a whole percent, or undefined before the first response reports one. */
async function contextPercent($: EngineInterface): Promise<number | undefined> {
  try {
    const { context } = await $.session.usage()
    const p = context?.percent
    return typeof p === 'number' ? Math.max(0, Math.min(100, Math.round(p))) : undefined
  } catch {
    return undefined
  }
}

export function band(on: On) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { name, color } = await here($)
    const percent = await contextPercent($)
    const { Box, Text, Svg } = $.ui.resolve(e) as any

    if (e.surface !== 'terminal' && Svg) {
      const row = (
        <Box flexDirection="row" width="100%">
          <Box flexGrow={1} flexShrink={1}>
            <Svg source={badgeBand(name, color)} alt={`${name} project band`} height={BAND_H} />
          </Box>
          {percent !== undefined && (
            <Svg source={meter(percent, color)} alt={`Context ${percent}% full`} width={METER_W} height={BAND_H} />
          )}
        </Box>
      )
      // The desktop draws the band in a gray rounded card with padding of its own:
      // about 8px across and 10px down. The shade covers that padding:
      // - across: marginX/paddingX, in ch (fractions allowed; the card clips the extra).
      // - down: negative vertical margins are dropped, and absolute offsets are whole
      //   lines (20px), so the holder reaches a line past each edge and the fill inside
      //   it takes half a line (marginY 1 = 10px) back, landing on the card's edges.
      // - borderStyle="single" is how a desktop Box gets the app's corner radius; the
      //   border is the shade, so no line shows.
      // The fill paints over what comes before it, so the row is laid twice: in the
      // flow for the height, and again on top of the fill.
      return (
        <Box flexDirection="row" marginX={-1.1} paddingX={1.1}>
          {row}
          <Box position="absolute" top={-1} bottom={-1} left={0} right={0} flexDirection="column">
            <Box flexGrow={1} marginY={1} backgroundColor={shade(color)} borderStyle="single" borderColor={shade(color)} />
          </Box>
          <Box position="absolute" top={0} bottom={0} left={1} right={1}>
            {row}
          </Box>
        </Box>
      )
    }
    return (
      <Box backgroundColor={color} width="100%" paddingX={1} flexDirection="row" justifyContent="space-between">
        <Text color="#000000" bold>
          {name}
        </Text>
        {percent !== undefined && <Text color="#000000">CTX {percent}%</Text>}
      </Box>
    )
  })

  // Redraw the meter when the context fill moves (once a response).
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('context')) {
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })
}
