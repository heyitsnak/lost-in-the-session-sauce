import type { EngineInterface } from 'claude-code'

// What falls or drifts over the /panes backdrop, in front of the panes' colors:
// snow, rain, leaves, pollen or fireflies. panes.tsx hands it to panes-shader.ts.
//
// By default it follows the season alone: the date, and the hemisphere the
// machine's time zone is in. That sends nothing. /weather on makes it live: the
// weather now in the time zone's city (America/Chicago is Chicago), or in the
// place the person names, from Open-Meteo, which needs no key. Dry weather there
// still shows what the season brings. An answer is shared by every session
// through the store and asked for again after REFRESH.

export const KINDS = ['none', 'snow', 'rain', 'leaves', 'pollen', 'fireflies'] as const
export type Kind = (typeof KINDS)[number]

/** What to draw: how much of it, 0 to 1, and the wind across, -1 (leftward) to 1. */
export type Sky = { kind: Kind; amount: number; wind: number }

export type Setting = { mode: 'season' } | { mode: 'off' } | { mode: 'live'; place?: string } | { mode: 'show'; kind: Kind }

/** The weather last read for a place. `asked` is the place as it was asked for. */
type Report = { asked: string; label: string; latitude: number; code: number; isDay: boolean; wind: number; at: number }

type Season = 'winter' | 'spring' | 'summer' | 'autumn'

const SETTING = 'weather'
const REPORT = 'weatherReport'
const MINUTE = 60_000
const REFRESH = 30 * MINUTE
const RETRY = 10 * MINUTE
/** A report older than this is no longer the weather: the season shows instead. */
const STALE = 180 * MINUTE
const TROPIC = 23.5
/** Wind, in km/h, that blows at full strength here. */
const FULL_WIND = 45
const NOTHING: Sky = { kind: 'none', amount: 0, wind: 0 }

// Time zones south of the equator, and ones in the tropics, where no snow or autumn comes. Rough, as the zone is.
const SOUTH =
  /^(Australia|Antarctica)\/|^America\/(Argentina\/|Buenos_Aires|Sao_Paulo|Santiago|Punta_Arenas|Montevideo|Asuncion)|^Africa\/(Johannesburg|Maseru|Mbabane|Gaborone|Windhoek|Maputo|Harare)|^Pacific\/(Auckland|Chatham)|^Atlantic\/Stanley/
const TROPICS =
  /^Australia\/Darwin|^Asia\/(Singapore|Kuala_Lumpur|Jakarta|Manila|Bangkok|Saigon|Ho_Chi_Minh|Colombo|Kolkata|Calcutta|Dhaka)|^America\/(Bogota|Caracas|Panama|Lima|Guayaquil|Puerto_Rico|Costa_Rica|Jamaica|Manaus|Fortaleza|Bahia|Recife)|^Africa\/(Lagos|Accra|Abidjan|Dakar|Nairobi|Kampala|Kinshasa|Luanda|Addis_Ababa)|^Pacific\/(Honolulu|Guam|Fiji)/

export const zoneNow = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The city a time zone is named after, or undefined for one that names none (UTC, Etc/GMT+5, EST5EDT). */
export function cityOf(zone: string) {
  return /^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//.test(zone)
    ? zone.split('/').at(-1)!.replaceAll('_', ' ')
    : undefined
}

/** The season at a latitude, or, with none known, where the time zone is. The tropics are always summer. */
export function seasonOf(now: number, zone: string, latitude?: number): Season {
  if (latitude === undefined ? TROPICS.test(zone) : Math.abs(latitude) < TROPIC) {
    return 'summer'
  }
  const isSouth = latitude === undefined ? SOUTH.test(zone) : latitude < 0
  const month = (new Date(now).getMonth() + (isSouth ? 6 : 0)) % 12
  return (['winter', 'spring', 'summer', 'autumn'] as const)[Math.floor(((month + 1) % 12) / 3)]!
}

/** What drifts by in dry weather. A dry winter day has nothing, unless the season is all there is to go by. */
function drySky(season: Season, isDay: boolean, wind: number, isSeasonAlone: boolean): Sky {
  switch (season) {
    case 'winter':
      return isSeasonAlone ? { kind: 'snow', amount: 0.45, wind } : { ...NOTHING, wind }
    case 'spring':
      return { kind: 'pollen', amount: 0.7, wind }
    case 'summer':
      return isDay ? { kind: 'pollen', amount: 0.35, wind } : { kind: 'fireflies', amount: 0.7, wind }
    case 'autumn':
      return { kind: 'leaves', amount: 0.5 + 0.5 * Math.abs(wind), wind }
  }
}

export function seasonSky(now: number, zone: string): Sky {
  const hour = new Date(now).getHours()
  return drySky(seasonOf(now, zone), hour >= 6 && hour < 20, 0.25, true)
}

/** How hard it snows or rains for a WMO weather code; undefined when nothing falls. */
function falling(code: number): { kind: 'snow' | 'rain'; amount: number } | undefined {
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return { kind: 'snow', amount: code === 75 || code === 86 ? 1 : code === 73 ? 0.7 : 0.4 }
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
    const isLight = [51, 53, 56, 61, 66, 80].includes(code)
    const isHeavy = [65, 67, 82, 95, 96, 99].includes(code)
    return { kind: 'rain', amount: isLight ? 0.35 : isHeavy ? 1 : 0.65 }
  }
  return undefined
}

export function skyFrom(report: Pick<Report, 'code' | 'isDay' | 'wind' | 'latitude'>, now: number, zone: string): Sky {
  const { code, isDay, wind, latitude } = report
  const wet = falling(code)
  return wet ? { ...wet, wind } : drySky(seasonOf(now, zone, latitude), isDay, wind, false)
}

export async function weatherSetting($: EngineInterface): Promise<Setting> {
  const stored = (await $.store.get(SETTING)) as Setting | null | undefined
  return stored && typeof stored === 'object' ? stored : { mode: 'season' }
}

export async function setWeather($: EngineInterface, setting: Setting) {
  await $.store.set(SETTING, setting)
}

const placeFor = (setting: Setting) => (setting.mode === 'live' ? (setting.place ?? cityOf(zoneNow())) : undefined)

type Place = { name: string; latitude: number; longitude: number; admin1?: string; country?: string; country_code?: string; timezone?: string }

async function getJson($: EngineInterface, url: string) {
  const { ok, status, text } = await $.http.fetch(url)
  if (!ok) {
    throw new Error(`Open-Meteo answered ${status}`)
  }
  return JSON.parse(text)
}

/** Finds a place by name. Text after a comma picks among its namesakes: "Portland, Maine". */
async function findPlace($: EngineInterface, asked: string, zone: string): Promise<Place> {
  const [name = '', hint = ''] = asked.split(',').map(part => part.trim())
  const found = await getJson($, `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=20&language=en&format=json`)
  const places = (found.results ?? []) as Place[]
  const wanted = hint.toLowerCase()
  const isHinted = (p: Place) => [p.admin1, p.country, p.country_code].some(part => part?.toLowerCase() === wanted)
  const place = (wanted ? places.find(isHinted) : places.find(p => p.timezone === zone)) ?? places[0]
  if (!place) {
    throw new Error(`no place called "${asked}" was found`)
  }
  return place
}

/** Reads the weather now at `asked` and saves it for every session. Throws with the reason it can't. */
export async function readWeather($: EngineInterface, asked: string): Promise<Report> {
  const place = await findPlace($, asked, zoneNow())
  // One decimal, about 10 km: near enough for the weather.
  const at = `latitude=${place.latitude.toFixed(1)}&longitude=${place.longitude.toFixed(1)}`
  const { current } = await getJson($, `https://api.open-meteo.com/v1/forecast?${at}&current=weather_code,is_day,wind_speed_10m,wind_direction_10m`)
  if (typeof current?.weather_code !== 'number') {
    throw new Error('Open-Meteo gave no weather')
  }
  // The direction is where the wind comes from: one from the west (270) blows rightward.
  const across = -Math.sin(((current.wind_direction_10m ?? 0) * Math.PI) / 180) * ((current.wind_speed_10m ?? 0) / FULL_WIND)
  const report: Report = {
    asked,
    label: [place.name, place.admin1 ?? place.country].filter(Boolean).join(', '),
    latitude: place.latitude,
    code: current.weather_code,
    isDay: current.is_day !== 0,
    wind: Math.max(-1, Math.min(1, across)),
    at: await $.clock.now(),
  }
  await $.store.set(REPORT, report)
  return report
}

async function reportFor($: EngineInterface, asked: string, now: number) {
  const report = (await $.store.get(REPORT)) as Report | null | undefined
  return report?.asked === asked && now - report.at < STALE ? report : undefined
}

let isReading = false
let triedAt = -Infinity

/** What to draw now. Live weather that is due is read behind this, never waited for; it shows at a later call. */
export async function skyNow($: EngineInterface): Promise<Sky> {
  const setting = await weatherSetting($)
  if (setting.mode === 'off') {
    return NOTHING
  }
  if (setting.mode === 'show') {
    return { kind: setting.kind, amount: 0.7, wind: 0.3 }
  }
  const now = await $.clock.now()
  const zone = zoneNow()
  const asked = placeFor(setting)
  if (asked === undefined) {
    return seasonSky(now, zone)
  }
  const report = await reportFor($, asked, now)
  if ((!report || now - report.at > REFRESH) && !isReading && now - triedAt > RETRY) {
    isReading = true
    triedAt = now
    void readWeather($, asked)
      .catch(error => $.ui.log(`weather: ${String(error)}`, { to: 'debug' }))
      .finally(() => {
        isReading = false
      })
  }
  return report ? skyFrom(report, now, zone) : seasonSky(now, zone)
}

/** One line for the person: what is drawn, and why. */
export async function weatherLine($: EngineInterface) {
  const setting = await weatherSetting($)
  const { kind } = await skyNow($)
  const what = kind === 'none' ? 'nothing falling' : kind
  switch (setting.mode) {
    case 'off':
      return 'off'
    case 'show':
      return `${what}, always`
    case 'season':
      return `${what}, by the season`
    case 'live': {
      const asked = placeFor(setting)
      const report = asked === undefined ? undefined : await reportFor($, asked, await $.clock.now())
      return report ? `${what}, live for ${report.label}` : `${what}, by the season until the weather${asked ? ` for ${asked}` : ''} can be read`
    }
  }
}
