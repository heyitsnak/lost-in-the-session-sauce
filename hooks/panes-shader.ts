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
//
// The backdrop covers the whole window (uv 0..1 is the window edge to edge),
// while `size` is the window scaled to a fixed area (about 1512 x 945 points),
// so points are not pixels. Hence fractions, not points, for the layout.
import {
  abs, clamp, exp, floor, length, max, min, mix, mod, picture, pointers, scene, shader, size, smoothstep, step, values,
  vec2, vec3, vec4,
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

// Bit `of` (1, 2, 4 or 8) of a whole number.
const bit = (n: number, of: number) => mod(floor(n / of + 0.01), 2)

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
      const c = scene.sample(vec2((slot + 0.5) / SLOTS, 0.99)).rgb
      const side = 1 - step(v.s, ux)
      const tinted = step(0.02, max(c.r, max(c.g, c.b))) * (1 - side)

      // Light or dark: the Svg's ground is drawn in the shown mode.
      const day = smoothstep(0.4, 0.6, scene.sample(vec2(0.5, 0.5)).g)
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
  ],
})
