// Pure collection ordering and multi-season grouping for the retailer portal.
// Keeps drops in natural numeric order (Drop 1, Drop 2, …, Drop 10) within each
// season (newest season first) and avoids multi-row pill sprawl on large catalogues.
import type { FacetValue } from '../api/types'

export const MAX_RAIL_COLLECTIONS = 6
export const LARGE_DOWNLOAD_THRESHOLD = 150
export const SMALL_DROP_MAX_COUNT = 10
export const SMALL_DROP_MAX_RATIO = 0.1

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

export interface SeasonCollectionGroup {
  /** Season key (e.g. "SS27", "AW26") or "" for ungrouped / no season. */
  key: string
  /** Display label for the season tab (empty string means fallback "Other" label). */
  label: string
  items: FacetValue[]
}

export interface CollectionGrouping {
  /** True when the portal should show a season switcher above the drop rail. */
  useSeasonTabs: boolean
  groups: SeasonCollectionGroup[]
}

function displayText(v: FacetValue): string {
  if (typeof v.label === 'string' && v.label.trim()) return v.label.trim()
  return v.value
}

/**
 * Extracts a canonical season tag (e.g. "SS27", "AW26", "FW26", "2027") from either
 * the explicit `season` field or the collection's name/value.
 */
export function extractSeason(v: FacetValue): string {
  const raw = (v.season ?? '').trim()
  if (raw) return raw.toUpperCase()
  const text = displayText(v)
  const code = text.match(/\b(SS|AW|FW|PS|PF|HW|VJ|NJ)\s*[-/]?\s*(\d{2}|\d{4})\b/i)
  if (code) {
    const yy = code[2].length === 4 ? code[2].slice(2) : code[2]
    return `${code[1].toUpperCase()}${yy}`
  }
  const year = text.match(/\b(20\d{2})\b/)
  return year ? year[1] : ''
}

/**
 * Chronological rank for a season code so newer seasons sort before older ones:
 * SS27 (274) > AW26 (263) > SS26 (262) > AW25 (253). Returns -1 when unknown.
 */
export function seasonRank(season: string): number {
  const s = season.trim().toUpperCase()
  if (!s) return -1
  const m = s.match(/^(SS|AW|FW|PS|PF|HW|VJ|NJ)(\d{2}|\d{4})$/)
  if (m) {
    const yr = Number(m[2].length === 4 ? m[2] : `20${m[2]}`)
    const half = m[1] === 'AW' || m[1] === 'FW' || m[1] === 'PF' || m[1] === 'HW' || m[1] === 'NJ' ? 3 : m[1] === 'PS' ? 1 : 2
    return yr * 10 + half
  }
  const y = s.match(/^(20\d{2})$/)
  if (y) return Number(y[1]) * 10
  return -1
}

function isLowVolumeDraft(v: FacetValue, seasonMaxCount: number): boolean {
  if (v.released_at) return false
  if (seasonMaxCount <= SMALL_DROP_MAX_COUNT) return false
  return v.count <= SMALL_DROP_MAX_COUNT && v.count <= seasonMaxCount * SMALL_DROP_MAX_RATIO
}

/**
 * Orders collections newest season first, natural numeric order within each season,
 * and pushes tiny unreleased trickle drops after the main drops of that season.
 */
export function orderCollections(collections: readonly FacetValue[]): FacetValue[] {
  if (collections.length <= 1) return [...collections]
  const bySeason = new Map<string, FacetValue[]>()
  for (const c of collections) {
    const key = extractSeason(c)
    const list = bySeason.get(key)
    if (list) list.push(c)
    else bySeason.set(key, [c])
  }
  const seasonKeys = [...bySeason.keys()].sort((a, b) => {
    const ra = seasonRank(a)
    const rb = seasonRank(b)
    if (ra !== rb) return rb - ra
    if (!a) return 1
    if (!b) return -1
    return natural.compare(b, a)
  })
  const out: FacetValue[] = []
  for (const key of seasonKeys) {
    const bucket = bySeason.get(key) ?? []
    const maxCount = bucket.reduce((m, x) => Math.max(m, x.count), 0)
    const sorted = [...bucket].sort((a, b) => {
      const la = isLowVolumeDraft(a, maxCount) ? 1 : 0
      const lb = isLowVolumeDraft(b, maxCount) ? 1 : 0
      if (la !== lb) return la - lb
      return natural.compare(displayText(a), displayText(b)) || natural.compare(a.value, b.value)
    })
    out.push(...sorted)
  }
  return out
}

/**
 * Groups ordered collections by season. Enables the season switcher when there are
 * multiple distinct named seasons or more than MAX_RAIL_COLLECTIONS drops.
 */
export function groupCollectionsBySeason(collections: readonly FacetValue[]): CollectionGrouping {
  const ordered = orderCollections(collections)
  const groups: SeasonCollectionGroup[] = []
  const byKey = new Map<string, SeasonCollectionGroup>()
  for (const c of ordered) {
    const key = extractSeason(c)
    let g = byKey.get(key)
    if (!g) {
      g = { key, label: key, items: [] }
      byKey.set(key, g)
      groups.push(g)
    }
    g.items.push(c)
  }
  const namedSeasons = groups.filter((g) => g.key !== '').length
  const useSeasonTabs = namedSeasons >= 2 || (ordered.length > MAX_RAIL_COLLECTIONS && groups.length >= 2)
  return { useSeasonTabs, groups }
}

/**
 * Picks which season tab should be active: an explicit user tab pick wins until the
 * URL collection changes; otherwise opens the season holding the active URL collection,
 * falling back to the first (newest) season.
 */
export function pickActiveSeason(groups: readonly SeasonCollectionGroup[], activeCollection: string | undefined, preferredSeason: string | null): string {
  if (!groups.length) return ''
  if (preferredSeason !== null && groups.some((g) => g.key === preferredSeason)) return preferredSeason
  if (activeCollection) {
    const hit = groups.find((g) => g.items.some((c) => c.value === activeCollection))
    if (hit) return hit.key
  }
  return groups[0].key
}
