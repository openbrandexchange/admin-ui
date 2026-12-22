// The keys of a viewer's selection. A key names one colour of an article (`{product id}::{colour
// code}`) or, without a colour, the whole article: every colour it has. Articles with one colour
// and selections saved before colours could be chosen use the whole-article key.

const SEPARATOR = '::'

/** One colour of an article, or the whole article when `color` is left out. */
export interface ColorRef {
  id: string
  color?: string | null
  /** Every colour code of the article, when known: needed to take one colour out of a whole article. */
  colors?: readonly string[]
}

export const selectionKey = (id: string, color?: string | null) => (color ? `${id}${SEPARATOR}${color}` : id)

export function parseSelectionKey(key: string): { id: string; color: string | null } {
  const at = key.indexOf(SEPARATOR)
  return at < 0 ? { id: key, color: null } : { id: key.slice(0, at), color: key.slice(at + SEPARATOR.length) || null }
}

/** Selected by itself, or as part of the whole article. */
export const isSelected = (keys: ReadonlySet<string>, { id, color }: ColorRef) => keys.has(id) || (!!color && keys.has(selectionKey(id, color)))

/** Adds keys at the end, each at most once; a whole article takes the place of its separate colours. */
export function addToSelection(keys: readonly string[], added: readonly string[]): string[] {
  const all = new Set([...keys, ...added])
  return [...all].filter((key) => {
    const { id, color } = parseSelectionKey(key)
    return !color || !all.has(id)
  })
}

/** Whether taking `ref` out needs the article's other colours, and they are not known yet. */
export const needsColors = (keys: ReadonlySet<string>, { id, color, colors }: ColorRef) => !!color && !colors && keys.has(id)

/** Selects or deselects one colour (or a whole article); the article's other colours stay as they are. */
export function toggleInSelection(keys: readonly string[], ref: ColorRef): string[] {
  const { id, color, colors = [] } = ref
  if (!isSelected(new Set(keys), ref)) return addToSelection(keys, [selectionKey(id, colors.length === 1 ? null : color)])
  const rest = color ? colors.filter((c) => c && c !== color).map((c) => selectionKey(id, c)) : []
  // The whole article was selected: its other colours take its place in the list.
  const next = keys.flatMap((key) => (key === id ? rest : key === selectionKey(id, color) ? [] : [key]))
  return [...new Set(next)]
}
