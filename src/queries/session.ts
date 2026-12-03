import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, req, setCsrfRefresher, setCsrfToken } from '../api/client'
import type { PublicBranding, Session } from '../api/types'

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: async (): Promise<Session> => {
    const s = await req(() => api.GET('/admin/api/session'))
    setCsrfToken(s.csrf_token)
    return s
  },
  staleTime: 60_000,
})

// The public branding (name, logo, look, login page) is public data, so the last answer is kept
// in this browser and shown while the fresh one loads: the login page and the portal's frame
// are in the brand's look from the first frame instead of popping in.
const BRANDING_KEY = 'obx.branding'
function rememberedBranding(): PublicBranding | undefined {
  try {
    const b = JSON.parse(localStorage.getItem(BRANDING_KEY) ?? 'null') as Partial<PublicBranding> | null
    return b && typeof b === 'object' && typeof b.name === 'string' && Array.isArray(b.languages) ? (b as PublicBranding) : undefined
  } catch {
    return undefined
  }
}

export const brandingQuery = queryOptions({
  queryKey: ['public-branding'],
  queryFn: async () => {
    const b = (await req(() => api.GET('/admin/api/public/branding'))) as PublicBranding
    try {
      localStorage.setItem(BRANDING_KEY, JSON.stringify(b))
    } catch {
      /* private mode: the next load starts without it */
    }
    return b
  },
  placeholderData: () => rememberedBranding(),
  staleTime: 5 * 60_000,
})

export const useSession = () => useQuery(sessionQuery)
export const useBranding = () => useQuery(brandingQuery)
/** The public branding when this page (or an earlier visit) already has it; never asks the node. */
export const useKnownBranding = () => useQuery({ ...brandingQuery, enabled: false }).data

/** Wire the CSRF refresh used by the client when the node answers csrf_failed. */
export function installCsrfRefresh(qc: ReturnType<typeof useQueryClient>) {
  setCsrfRefresher(async () => (await qc.fetchQuery({ ...sessionQuery, staleTime: 0 })).csrf_token)
}

/** Every call that returns a fresh Session (login, setup, invite, reset) updates the cache. */
export function useSessionSetter() {
  const qc = useQueryClient()
  return (s: Session) => {
    setCsrfToken(s.csrf_token)
    qc.setQueryData(sessionQuery.queryKey, s)
    // Everything else belongs to the previous viewer.
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' && q.queryKey[0] !== 'public-branding' })
  }
}

export function useLogin() {
  const setSession = useSessionSetter()
  return useMutation({
    mutationFn: (body: { email: string; password: string }) => req(() => api.POST('/admin/api/session/login', { body })),
    onSuccess: setSession,
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => req(() => api.POST('/admin/api/session/logout')),
    onSettled: async () => {
      qc.clear()
      await qc.fetchQuery(sessionQuery)
    },
  })
}

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; language?: string; current_password?: string; new_password?: string }) =>
      req(() => api.PATCH('/admin/api/me', { body })),
    onSuccess: (s) => {
      setCsrfToken(s.csrf_token)
      qc.setQueryData(sessionQuery.queryKey, s)
    },
  })
}
