// Retailer portal server state. Admins get the same data as a preview.
import { useState } from 'react'
import { infiniteQueryOptions, keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError, api, rawRequest, req } from '../api/client'
import { splitCodes } from '../lib/validate'
import { sinceDays } from '../lib/prefs'
import { isSelected, needsColors, toggleInSelection, type ColorRef } from '../lib/selection'
import type { CollectionMediaItem, CollectionMediaResponse, DownloadJobInput, GtinLookupResult, Problem, OrderLookupResult, PortalFilter, PortalProductSummary, PortalViewer, ProductDetail, Selection } from '../api/types'

export const PAGE_SIZE = 48

export const viewerQuery = queryOptions({
  queryKey: ['portal', 'viewer'],
  queryFn: async () => (await req(() => api.GET('/admin/api/portal/viewer'))) as PortalViewer,
  staleTime: 60_000,
})
export const useViewer = () => useQuery(viewerQuery)

/** Convert catalog URL search params (including `new: '7' | '30' | '90'`) to canonical API filter. */
export function toPortalFilter(s: PortalFilter & { new?: '7' | '30' | '90' }): PortalFilter {
  const { new: days, ...rest } = s
  return { ...rest, updated_since: days ? sinceDays(Number(days)) : undefined }
}

/** Drop empty filter values so query keys (and URLs) stay canonical. */
export function cleanFilter(f: PortalFilter): PortalFilter {
  const out: PortalFilter = {}
  if (f.q?.trim()) out.q = f.q.trim()
  for (const k of ['brand_id', 'item_type', 'color', 'season', 'collection', 'target_group', 'qualifier'] as const) {
    if (f[k]?.length) out[k] = [...f[k]!].sort()
  }
  if (f.updated_since) out.updated_since = f.updated_since
  return out
}

export const portalProductsQuery = (filter: PortalFilter) =>
  infiniteQueryOptions({
    queryKey: ['portal', 'products', cleanFilter(filter)],
    queryFn: ({ pageParam }) =>
      req(() =>
        api.GET('/admin/api/portal/products', {
          params: { query: { ...cleanFilter(filter), cursor: pageParam, limit: PAGE_SIZE } as never },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })

export const facetsQuery = (filter: PortalFilter) =>
  queryOptions({
    queryKey: ['portal', 'facets', cleanFilter(filter)],
    queryFn: () =>
      req(() => api.GET('/admin/api/portal/facets', { params: { query: cleanFilter(filter) } })),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  })

const getProduct = async (id: string) => (await req(() => api.GET('/admin/api/portal/products/{id}', { params: { path: { id } } }))) as ProductDetail

/**
 * An article by its id, or by its article number: start page links name articles the way
 * brands know them (`/products/MN-1001`).
 */
export const portalProductQuery = (id: string) =>
  queryOptions({
    queryKey: ['portal', 'product', id],
    queryFn: async () => {
      try {
        return await getProduct(id)
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e
        const page = await req(() => api.GET('/admin/api/portal/products', { params: { query: { q: id, limit: 10 } as never } }))
        const match = page.items.find((p) => p.style_number.toLowerCase() === id.toLowerCase())
        if (!match) throw e
        return getProduct(match.id)
      }
    },
    staleTime: 60_000,
  })

/** Campaign film, reels and stills of one collection. Missing or 404/204 = empty list. */
export const collectionMediaQuery = (collection: string) =>
  queryOptions({
    queryKey: ['portal', 'collection-media', collection],
    queryFn: async (): Promise<CollectionMediaItem[]> => {
      try {
        const res = await rawRequest('GET', `/admin/api/portal/collections/${encodeURIComponent(collection)}/media`, {
          headers: { Accept: 'application/json' },
        })
        if (res.status === 204) return []
        const data = (await res.json().catch(() => null)) as Partial<CollectionMediaResponse> | null
        return Array.isArray(data?.items) ? data.items : []
      } catch {
        return []
      }
    },
    staleTime: 60_000,
    retry: false,
  })

/**
 * Render-as-you-fetch loader helper for the catalogue: starts products, filtered facets,
 * unfiltered facets (needed to detect single-collection portals) and campaign media in parallel
 * so campaign media is already in cache on the first paint and never pops in above the grid.
 */
export async function prefetchCatalog(
  qc: QueryClient,
  search: PortalFilter & { new?: '7' | '30' | '90' },
  opts: { awaitCampaign?: boolean; timeoutMs?: number } = {},
): Promise<void> {
  const filter = toPortalFilter(search)
  const productsP = qc.prefetchInfiniteQuery(portalProductsQuery(filter))
  const facetsP = qc.prefetchQuery(facetsQuery(filter))
  const allFacetsP = qc.ensureQueryData(facetsQuery({})).catch(() => undefined)

  // Explicit single collection: start campaign media right away in parallel with facets.
  // No collection chosen: once unfiltered facets arrive, prefetch media if there is only one collection.
  const campaignP =
    search.collection?.length === 1
      ? qc.ensureQueryData(collectionMediaQuery(search.collection[0])).catch(() => undefined)
      : !search.collection?.length
        ? allFacetsP.then((all) => (all?.collections.length === 1 ? qc.ensureQueryData(collectionMediaQuery(all.collections[0].value)).catch(() => undefined) : undefined))
        : Promise.resolve(undefined)

  void productsP
  void facetsP

  if (opts.awaitCampaign === false) return

  const ready = campaignP.then(() => undefined)
  const timeoutMs = opts.timeoutMs ?? 1500
  if (timeoutMs <= 0) {
    await ready
    return
  }
  await Promise.race([
    ready,
    new Promise<void>((resolve) => {
      setTimeout(resolve, timeoutMs)
    }),
  ])
}

/**
 * The selection keys of every article of a filter (for "select all"). `keysOf` names the keys of
 * one page's articles. Stops paging once there are more than `max`, so the caller can tell that
 * not everything fits.
 */
export async function fetchAllSelectionKeys(filter: PortalFilter, max: number, keysOf: (items: PortalProductSummary[]) => string[]): Promise<string[]> {
  const keys: string[] = []
  let cursor: string | undefined
  do {
    const page = await req(() =>
      api.GET('/admin/api/portal/products', { params: { query: { ...cleanFilter(filter), cursor, limit: 200 } as never } }),
    )
    keys.push(...keysOf(page.items))
    cursor = page.next_cursor ?? undefined
  } while (cursor && keys.length <= max)
  return keys
}

// ---------------------------------------------------------------- selection (server-side, per user)

export const selectionQuery = queryOptions({
  queryKey: ['portal', 'selection'],
  queryFn: () => req(() => api.GET('/admin/api/portal/selection')),
})
export const useSelection = () => useQuery(selectionQuery)

/**
 * Replace the selection. Optimistic: the checkbox flips at once; the server's answer (which
 * drops invisible ids and recounts images) replaces the guess.
 */
export function useSetSelection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (productIds: string[]) =>
      req(() => api.PUT('/admin/api/portal/selection', { body: { product_ids: productIds } })),
    onMutate: async (productIds) => {
      await qc.cancelQueries({ queryKey: selectionQuery.queryKey })
      const previous = qc.getQueryData<Selection>(selectionQuery.queryKey)
      qc.setQueryData<Selection>(selectionQuery.queryKey, {
        product_ids: productIds,
        image_count: previous?.image_count ?? 0,
        updated_at: previous?.updated_at ?? null,
      })
      return { previous }
    },
    onError: (_e, _v, ctx) => ctx?.previous && qc.setQueryData(selectionQuery.queryKey, ctx.previous),
    onSuccess: (sel) => qc.setQueryData(selectionQuery.queryKey, sel),
    onSettled: () => qc.invalidateQueries({ queryKey: viewerQuery.queryKey }),
  })
}

/** The colour codes in an article's detail: of its photos and of its sizes. */
export const detailColors = (p: ProductDetail) => [...new Set([...p.assets.map((a) => a.color_code), ...p.variants.map((v) => v.color.code)])].filter((c): c is string => !!c)

const MAX_SELECTION = 1000

/** The selection per colour, with a toggle that respects the selection's limit. */
export function useSelectionToggle() {
  const qc = useQueryClient()
  const viewer = useViewer()
  const selection = useSelection()
  const setSelection = useSetSelection()
  const selected = new Set(selection.data?.product_ids ?? [])
  const max = viewer.data?.limits?.selection_max_products ?? MAX_SELECTION
  const [full, setFull] = useState(false)
  const change = useMutation({
    mutationFn: async (ref: ColorRef) => {
      const { product_ids: keys } = await qc.ensureQueryData(selectionQuery)
      // Taking one colour out of a whole article needs its other colours; not every page knows them.
      const colors = needsColors(new Set(keys), ref) ? detailColors(await qc.fetchQuery(portalProductQuery(ref.id))) : ref.colors
      const next = toggleInSelection(keys, { ...ref, colors })
      setFull(next.length > max)
      if (next.length <= max) await setSelection.mutateAsync(next)
    },
  })
  return {
    selected,
    isSelected: (ref: ColorRef) => isSelected(selected, ref),
    toggle: (ref: ColorRef) => change.mutate(ref),
    full,
    max,
    error: change.error,
    setSelection,
  }
}

export function useClearSelection() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => req(() => api.DELETE('/admin/api/portal/selection')),
    onMutate: () => qc.setQueryData<Selection>(selectionQuery.queryKey, { product_ids: [], image_count: 0, updated_at: null }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['portal'] }),
  })
}

// ---------------------------------------------------------------- EAN list

/** The EAN-only answer of a node without order-lookup, in the order-lookup's three groups. */
export function fromGtinLookup(r: GtinLookupResult): OrderLookupResult {
  const ready = r.products.map((p) => {
    const assets = (p as ProductDetail).assets ?? []
    return {
      product_id: p.id,
      style_number: p.style_number,
      name: p.name,
      thumb_url: assets[0]?.renditions.thumb.url ?? null,
      image_count: assets.length,
      inputs: r.results.filter((x) => x.product_id === p.id).map((x) => x.input),
    }
  })
  return { ready, coming_soon: [], unknown: r.results.filter((x) => x.status !== 'matched').map((x) => ({ input: x.input })) }
}

/** The files a node reads an order from. */
const ORDER_FILE = /\.(pdf|xlsx|xlsm|xlsb|xls|ods|csv|tsv|txt)$/i
const TEXT_FILE = /\.(csv|tsv|txt)$/i
/** Most pasted text a node takes. */
export const ORDER_TEXT_MAX_BYTES = 2 * 1024 * 1024
/** Codes per `gtin-lookup` call (the node's own limit when it says less). */
const GTIN_LOOKUP_CHUNK = 2000

/** A text file as Excel and shop software write it: UTF-8, or UTF-16 with its byte order mark. */
async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  return new TextDecoder(encoding).decode(bytes)
}

export const unsupportedFile = () => new ApiError(415, { obx_error: 'unsupported_media_type', status: 415, title: 'Unsupported Media Type' } as Problem)

/**
 * Look up an order: pasted codes or a dropped file. Nodes without `order-lookup` (404) get the
 * codes through `gtin-lookup` as a list, so an article number is never cut into digit chunks;
 * a CSV or text file is read here for them, a PDF or workbook needs the node.
 */
export async function lookupOrder({ text, file, gtinLookupMax }: { text: string; file?: File | null; gtinLookupMax?: number }): Promise<OrderLookupResult> {
  let body: FormData | string
  if (file) {
    const form = new FormData()
    form.append('file', file, file.name)
    if (text.trim()) form.append('text', text)
    body = form
  } else body = JSON.stringify({ text })
  try {
    const res = await rawRequest('POST', '/admin/api/portal/order-lookup', { body, contentType: file ? undefined : 'application/json', headers: { Accept: 'application/json' } })
    const r = (await res.json()) as Partial<OrderLookupResult>
    return { ready: r.ready ?? [], coming_soon: r.coming_soon ?? [], unknown: r.unknown ?? [], total_images: r.total_images, data_formats: r.data_formats }
  } catch (e) {
    if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 405)) throw e
  }
  let all = text
  if (file) {
    if (!TEXT_FILE.test(file.name)) throw unsupportedFile()
    all += '\n' + (await readText(file))
  }
  // A long order goes in parts: `gtin-lookup` takes a limited number of codes per call.
  const gtins = splitCodes(all)
  const size = Math.max(1, Math.min(gtinLookupMax ?? GTIN_LOOKUP_CHUNK, GTIN_LOOKUP_CHUNK))
  const found: GtinLookupResult = { results: [], products: [] }
  const seen = new Set<string>()
  for (let i = 0; i < Math.max(gtins.length, 1); i += size) {
    const part = await req(() => api.POST('/admin/api/portal/gtin-lookup', { body: { gtins: gtins.slice(i, i + size) } }))
    found.results.push(...part.results)
    for (const p of part.products) if (!seen.has(p.id)) {
      seen.add(p.id)
      found.products.push(p)
    }
  }
  return fromGtinLookup(found)
}

export const isOrderFile = (f: File) => ORDER_FILE.test(f.name)

export function useOrderLookup() {
  return useMutation({ mutationFn: lookupOrder })
}

// ---------------------------------------------------------------- background downloads

export const downloadJobsQuery = queryOptions({
  queryKey: ['portal', 'download-jobs'],
  queryFn: () => req(() => api.GET('/admin/api/portal/download-jobs')),
  // Poll while something is being built; stop once everything is finished.
  refetchInterval: (q) =>
    q.state.data?.items.some((j) => j.status === 'queued' || j.status === 'running') ? 2000 : false,
})
export const useDownloadJobs = () => useQuery(downloadJobsQuery)

export function useCreateDownloadJob() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: DownloadJobInput) => req(() => api.POST('/admin/api/portal/download-jobs', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: downloadJobsQuery.queryKey }),
  })
}

// ---------------------------------------------------------------- retailer's own API keys

export const portalApiClientsQuery = queryOptions({
  queryKey: ['portal', 'api-clients'],
  queryFn: () => req(() => api.GET('/admin/api/portal/api-clients')),
})

export function usePortalApiClientMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: portalApiClientsQuery.queryKey })
  return {
    create: useMutation({
      mutationFn: (name: string) => req(() => api.POST('/admin/api/portal/api-clients', { body: { name } })),
      onSuccess: invalidate,
    }),
    rotate: useMutation({
      mutationFn: (id: string) => req(() => api.POST('/admin/api/portal/api-clients/{id}/rotate', { params: { path: { id } } })),
      onSuccess: invalidate,
    }),
    revoke: useMutation({
      mutationFn: (id: string) => req(() => api.DELETE('/admin/api/portal/api-clients/{id}', { params: { path: { id } } })),
      onSuccess: invalidate,
    }),
  }
}
