import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { cityOf, seasonOf, seasonSky, skyFrom } from '../hooks/weather'

const NOON = (month: number) => Date.UTC(2026, month - 1, 15, 12, 0, 0)
const CHICAGO = 'America/Chicago'

// A session with no backdrop, and an Open-Meteo that knows two Portlands and answers with `weather`.
function outside(on: On) {
  const world = { asked: [] as string[], isDown: false, weather: { weather_code: 73, is_day: 1, wind_speed_10m: 45, wind_direction_10m: 270 } }
  mock.store(on, {})
  mock.env(on, {})
  const clock = mock.clock(on, { now: NOON(12) })
  on('session.surfaces', () => ({ value: ['desktop'] }) as any)
  on('http.fetch', (_, e) => {
    world.asked.push(e.url)
    if (world.isDown) return { value: { status: 503, ok: false, headers: {}, text: '' } }
    const places = [
      { name: 'Portland', admin1: 'Oregon', country: 'United States', latitude: 45.52345, longitude: -122.67621 },
      { name: 'Portland', admin1: 'Maine', country: 'United States', latitude: 43.66147, longitude: -70.25533 },
    ]
    const body = !e.url.includes('geocoding') ? { current: world.weather } : e.url.includes('Portland') ? { results: places } : {}
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  return Object.assign(world, { clock })
}
const run = async ($: any, args = '') => String((await $.command.run({ command: 'weather', args }))?.text)

test('the season follows the date, the hemisphere and the tropics', async () => {
  expect([1, 4, 7, 10, 12].map(m => seasonOf(NOON(m), CHICAGO))).toEqual(['winter', 'spring', 'summer', 'autumn', 'winter'])
  expect(seasonOf(NOON(12), 'Australia/Sydney')).toBe('summer')
  expect(seasonOf(NOON(12), 'Asia/Singapore')).toBe('summer')
  // A known latitude wins over the zone.
  expect(seasonOf(NOON(12), CHICAGO, -33)).toBe('summer')
  expect([1, 4, 7, 10].map(m => seasonSky(NOON(m), CHICAGO).kind)).toEqual(['snow', 'pollen', 'pollen', 'leaves'])
})

test('a time zone names its city, or none', async () => {
  expect(cityOf('America/New_York')).toBe('New York')
  expect(cityOf('America/Argentina/Buenos_Aires')).toBe('Buenos Aires')
  expect(cityOf('UTC')).toBeUndefined()
  expect(cityOf('Etc/GMT+5')).toBeUndefined()
})

test('live weather draws what falls, and the season when it is dry', async () => {
  const at = { isDay: true, wind: 0.5, latitude: 42 }
  expect(skyFrom({ ...at, code: 75 }, NOON(1), CHICAGO)).toEqual({ kind: 'snow', amount: 1, wind: 0.5 })
  expect(skyFrom({ ...at, code: 61 }, NOON(7), CHICAGO).kind).toBe('rain')
  expect(skyFrom({ ...at, code: 0 }, NOON(10), CHICAGO).kind).toBe('leaves')
  expect(skyFrom({ ...at, code: 0, isDay: false }, NOON(7), CHICAGO).kind).toBe('fireflies')
  expect(skyFrom({ ...at, code: 0 }, NOON(1), CHICAGO).kind).toBe('none') // a dry winter day
})

test('by default it follows the season and asks the network nothing', async ($, on) => {
  const world = outside(on)
  const said = await run($)
  expect(said).toContain('snow, by the season')
  expect(said).toContain('off here: /panes on')
  expect(world.asked).toHaveLength(0)
})

test('/weather <place> is live there, sends rounded coordinates, and keeps its answer for half an hour', async ($, on) => {
  const world = outside(on)
  expect(await run($, 'Portland, Maine')).toContain('snow, live for Portland, Maine')
  expect(world.asked).toHaveLength(2)
  expect(world.asked[1]).toContain('latitude=43.7&longitude=-70.3&')

  await run($)
  expect(world.asked).toHaveLength(2)

  world.weather = { ...world.weather, weather_code: 63 }
  await world.clock.advance(31 * 60_000)
  await run($) // due: read behind this answer
  await world.clock.advance(10)
  expect(await run($)).toContain('rain, live for Portland, Maine')

  // The service stays down: the last report stands a while, then the season.
  world.isDown = true
  await world.clock.advance(60 * 60_000)
  expect(await run($)).toContain('rain, live')
  await world.clock.advance(180 * 60_000)
  expect(await run($)).toContain('snow, by the season until')
})

test('a place that is not found, or a time zone with no city, changes nothing', async ($, on) => {
  const world = outside(on)
  expect(await run($, 'Nowhereville')).toContain('no place called "Nowhereville"')
  expect(await run($, 'on')).toContain('names no city') // the test kit's zone is UTC
  world.isDown = true
  expect(await run($, 'Portland')).toContain('answered 503')
  expect(await run($)).toContain('by the season')
})

test('/weather show keeps one kind, /weather off has none', async ($, on) => {
  outside(on)
  expect(await run($, 'show leaves')).toContain('leaves, always')
  expect(await run($, 'show frogs')).toContain('/weather show <snow|rain|leaves|pollen|fireflies>')
  expect(await run($, 'off')).toContain('Weather: off')
  expect(await run($, 'season')).toContain('snow, by the season')
})
