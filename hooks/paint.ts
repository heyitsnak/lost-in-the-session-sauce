// Color math and SVG text helpers that the band and the look share.

export const FONT = "font-family='Segoe UI, system-ui, sans-serif'"

const rgb = (color: string) => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))

const hex = (channels: number[]) =>
  '#' + channels.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')

/** A dark shade: `k` of the color over near-black. 0.15 is the band's. */
export function shade(color: string, k = 0.15) {
  return hex(rgb(color).map(v => v * k + 8))
}

/** A pale tint: `k` of the color over white, for light mode. */
export function tint(color: string, k = 0.12) {
  return hex(rgb(color).map(v => 255 - (255 - v) * k))
}

/** Squared distance between two #RRGGBB colors. */
export function distance(a: string, b: string) {
  const [r, g, bl] = rgb(a)
  const [r2, g2, b2] = rgb(b)
  return (r! - r2!) ** 2 + (g! - g2!) ** 2 + (bl! - b2!) ** 2
}

/** Text made safe to put inside SVG markup. */
export const esc = (s: string) =>
  s.replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;' })[c] as string)
