// The /panes backdrop (panes.tsx sends its numbers and draws its Svg).
//
// The desktop app draws one backdrop for the whole window, the primary
// session's, under every split pane. This paints it per pane: each pane's
// region faintly tinted in its own session's project color, a thin line and a
// soft glow along its edges that brighten near the pointer, a glow under the
// pointer, and a ring from each click, all in that pane's color.
//
// The layout comes as fractions of the window, so it holds at any window size:
// `s` the sidebar's width, `t` the title bar's height, `rows` which columns
// have two rows, `split` the row split, `c1..c3` the column edges (2 = no such
// column). Each pane's color is in the still Svg: a strip of 8 swatches along
// the top 2%, under the title bar, two a column (top, bottom), black for none.
// A ninth swatch is the weather (weather.ts): red its kind, green how much, blue
// the wind. It falls over the whole window in its own colors, in front of the
// panes, and knows nothing of them.
//
// The backdrop covers the whole window (uv 0..1 is the window edge to edge),
// while `size` is the window scaled to a fixed area (about 1512 x 945 points),
// so points are not pixels. Hence fractions, not points, for the layout.
import {
  abs, clamp, cos, exp, floor, fract, length, max, min, mix, mod, normalize, picture, pointers, scene, shader, shapes,
  sin, size, smoothstep, step, time, values, vec2, vec3, vec4,
} from 'claude-code/shader'

const v = values({
  s: [0, 1],
  t: [0, 1],
  rows: [0, 15],
  split: [0, 1],
  c1: [0, 2],
  c2: [0, 2],
  c3: [0, 2],
})

const SLOTS = 8
const CELLS = SLOTS + 1

// Bit `of` (1, 2, 4 or 8) of a whole number.
const bit = (n: number, of: number) => mod(floor(n / of + 0.01), 2)

// Light (1) or dark (0): the Svg's ground is drawn in the shown mode.
const daylight = () => smoothstep(0.4, 0.6, scene.sample(vec2(0.5, 0.5)).g)

// 1 when a whole number is `of`, else 0.
const is = (n: number, of: number) => 1 - step(0.5, abs(n - of))
// A number from 0 to 1 for a flake, the same each frame.
const chance = (n: number, k: number) => fract(sin(n * 12.9898 + k * 78.233) * 43758.5453)

const FLAKES = 240
const MARGIN = 24 // points past the window's edges where a flake turns round

// One quad a flake, `z` how near it is: near ones are larger, faster and clearer.
// `a` is its color and strength, `b` where in the quad a pixel is, and its kind.
// Kept faint and sparse: the app stops a shader whose light keeps flashing.
const weather = shapes(
  { count: 4, instances: FLAKES, cover: 0.25, draw: 'strip' },
  (vertex, i) => {
    const sky = scene.sample(vec2((SLOTS + 0.5) / CELLS, 0.99))
    const kind = floor(sky.r * 5 + 0.5)
    const wind = sky.b * 2 - 1
    const snow = is(kind, 1)
    const rain = is(kind, 2)
    const leaf = is(kind, 3)
    const pollen = is(kind, 4)
    const fly = is(kind, 5)
    const z = chance(i, 1)
    const own = chance(i, 2)
    const turn = own * 6.283

    // Points a second, down and across.
    const fall = 1 + snow * (20 + 34 * z) + rain * (480 + 240 * z) + leaf * (28 + 30 * z) + pollen * (5 + 8 * z) + fly * 2
    const drift = wind * (snow * (18 + 26 * z) + rain * 170 + leaf * (36 + 44 * z) + pollen * (16 + 26 * z) + fly * 3)
    const wide = size.x + 2 * MARGIN
    const tall = size.y + 2 * MARGIN
    // Each trip down starts somewhere else along the top.
    const trips = own + (time * fall) / tall
    const down = fract(trips)
    const from = chance(i + 131 * mod(floor(trips), 89), 3)
    const sway = (snow * 10 + leaf * 30 + pollen * 16 + fly * 34) * sin(time * (0.35 + 0.4 * z) + turn)
    const bob = (pollen * 12 + fly * 24) * sin(time * (0.25 + 0.3 * own) + 2 * turn)
    const x = mod(from * wide + (drift * down * tall) / fall + sway, wide) - MARGIN
    const y = size.y + MARGIN - down * tall + bob

    // Its half width and height, and which way is up: along the fall for rain, tumbling for a leaf.
    const round = snow * (1.5 + 3 * z * z) + pollen * (1.3 + 1.7 * z * z) + fly * (9 + 7 * z)
    const w = round + rain * (0.9 + 0.5 * z) + leaf * (3.5 + 3.5 * z) * (0.35 + 0.65 * abs(cos(time * 0.9 + turn)))
    const h = round + rain * (9 + 12 * z) + leaf * (7 + 7 * z)
    const spin = leaf * (turn + 0.9 * sin(time * 0.6 + turn))
    const up = normalize(mix(vec2(sin(spin), cos(spin)), vec2(-drift, fall), rain))
    const u = mod(vertex, 2) * 2 - 1
    const v = floor(vertex / 2) * 2 - 1
    const px = x + up.y * u * w + up.x * v * h
    const py = y - up.x * u * w + up.y * v * h

    const day = daylight()
    const autumn = mix(mix(vec3(0.62, 0.22, 0.1), vec3(0.82, 0.42, 0.12), smoothstep(0, 0.5, own)), vec3(0.86, 0.64, 0.2), smoothstep(0.5, 1, own))
    const color =
      snow * mix(vec3(0.92, 0.95, 1), vec3(0.52, 0.63, 0.78), day) +
      rain * mix(vec3(0.62, 0.73, 0.88), vec3(0.32, 0.45, 0.62), day) +
      leaf * autumn +
      pollen * mix(vec3(0.95, 0.86, 0.48), vec3(0.74, 0.58, 0.1), day) +
      fly * mix(vec3(0.78, 0.94, 0.38), vec3(0.55, 0.62, 0.1), day)
    const glow = 0.5 + 0.5 * sin(time * (0.7 + 0.5 * z) + 3 * turn)
    const alpha = snow * (0.3 + 0.45 * z) + rain * (0.2 + 0.2 * z) + leaf * (0.5 + 0.3 * z) + pollen * (0.3 + 0.35 * z) + fly * (0.35 + 0.6 * glow * glow)

    const most = snow * 240 + rain * 210 + leaf * 44 + pollen * 150 + fly * 48
    return {
      at: vec2((2 * px) / size.x - 1, (2 * py) / size.y - 1),
      a: vec4(vec3(color), alpha),
      b: vec4(u, v, kind, 0),
      hide: i >= most * sky.g,
    }
  },
  s => {
    const u = abs(s.b.x)
    const v = s.b.y
    const d = length(s.b.xy)
    const dot = 1 - smoothstep(0.35, 1, d)
    const streak = (1 - smoothstep(0.3, 1, u)) * (0.5 - 0.5 * v) // brightest at its foot
    const blade = 1 - smoothstep(0.8, 1, u / max(1 - v * v, 0.05))
    const ember = (0.45 * exp(-5 * d * d) + 0.55 * (1 - smoothstep(0.12, 0.26, d))) * (1 - smoothstep(0.7, 1, d))
    const rain = is(s.b.z, 2)
    const leaf = is(s.b.z, 3)
    const fly = is(s.b.z, 5)
    const alpha = s.a.a * mix(mix(mix(dot, streak, rain), blade, leaf), ember, fly)
    const vein = 1 - 0.3 * leaf * (1 - smoothstep(0.08, 0.2, u))
    return vec4(s.a.rgb * vein * alpha, alpha)
  },
)

export default shader({
  fps: 60,
  passes: [
    picture(p => {
      const ux = p.uv.x
      const uy = 1 - p.uv.y
      const fx = (ux - v.s) / max(1 - v.s, 0.01)
      const fy = (uy - v.t) / max(1 - v.t, 0.01)

      // Which column (0 to 3), and whether this pixel is in its bottom pane.
      const col = step(v.c1, fx) + step(v.c2, fx) + step(v.c3, fx)
      const is1 = step(0.5, col) - step(1.5, col)
      const is2 = step(1.5, col) - step(2.5, col)
      const is3 = step(2.5, col)
      const is0 = 1 - step(0.5, col)
      const two = is0 * bit(v.rows, 1) + is1 * bit(v.rows, 2) + is2 * bit(v.rows, 4) + is3 * bit(v.rows, 8)
      const slot = 2 * col + two * step(v.split, fy)

      // That pane's exact color, read from its swatch in the Svg's top strip.
      const c = scene.sample(vec2((slot + 0.5) / CELLS, 0.99)).rgb
      const side = 1 - step(v.s, ux)
      const tinted = step(0.02, max(c.r, max(c.g, c.b))) * (1 - side)

      const day = daylight()
      const dark = vec3(0.07, 0.07, 0.07) + c * 0.07 * tinted
      const light = vec3(0.96, 0.96, 0.96) - (vec3(1, 1, 1) - c) * 0.04 * tinted
      const lit = mix(vec3(0.6, 0.6, 0.6), mix(c, vec3(1, 1, 1), 0.2), tinted)

      // This pane's box, as fractions of the pane area, and how far this pixel
      // is from its nearest edge, in points.
      const low = two * step(v.split, fy)
      const x0 = is1 * v.c1 + is2 * v.c2 + is3 * v.c3
      const x1 = min(1, is0 * v.c1 + is1 * v.c2 + is2 * v.c3 + is3)
      const y0 = low * v.split
      const y1 = mix(1, v.split, two * (1 - low))
      const wide = (1 - v.s) * size.x
      const tall = (1 - v.t) * size.y
      const edge = min(min((fx - x0) * wide, (x1 - fx) * wide), min((fy - y0) * tall, (y1 - fy) * tall))
      // The pointer glow (a soft spot about 55 points wide), the click rings, and
      // how near the pointer is to this pixel (1 on it, fading out about 160
      // points away), which lights up the border below.
      let a = 0
      let near = 0
      for (const f of pointers) {
        const d = length(p.point - f.at)
        const here = 1 - smoothstep(0, 0.8, f.gone)
        a = max(a, 0.3 * exp(-(d * d) / 3025) * here)
        near = max(near, exp(-(d * d) / 12800) * here)
        const t = f.age
        const live = f.down * clamp(1 - t / 0.9, 0, 1)
        const ring = 1 - smoothstep(2, 4, abs(d - (24 + t * 320)))
        a = max(a, 0.55 * ring * live)
      }

      // The border: a solid 1.5-point line in the pane's color, and a soft glow
      // off it that fades out over about 18 points into the pane. Near the
      // pointer the line goes to full strength and lightens, and the glow
      // doubles and reaches about 32 points in.
      const line = (1 - smoothstep(1.2, 1.8, edge)) * (0.8 + 0.2 * near)
      const off = 1 - smoothstep(1.5, 18 + 14 * near, edge)
      const band = line + (0.35 + 0.35 * near) * off * off
      const rim = mix(vec3(0.22, 0.22, 0.22), mix(c, vec3(1, 1, 1), 0.1 + 0.3 * near), tinted)
      const ground = mix(mix(dark, light, day), rim, clamp(band, 0, 1) * (1 - side))
      return vec4(mix(ground, lit, a), 1)
    }),
    weather,
  ],
})
