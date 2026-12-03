// A colour a node may send with a colour name (`hex`, additive to the spec): the brand's own
// colour from its palette or ERP colour table. Shown as a swatch only when it is a real hex
// colour; anything else is ignored and the UI falls back to the image or the name.

const SWATCH = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** `#RGB` or `#RRGGBB` as lower-case `#rrggbb`, else null. */
export function swatchHex(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (!SWATCH.test(v)) return null
  const digits = v.slice(1).toLowerCase()
  return '#' + (digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits)
}

/** An address a footer may link to: http(s) only, else the name is plain text. */
export function webUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return /^https?:\/\/[^\s/]/i.test(v) ? v : null
}
