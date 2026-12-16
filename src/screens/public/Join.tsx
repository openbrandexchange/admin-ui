import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { JoinLinkInfo, Problem, Session } from '../../api/types'
import { ApiError, apiUrl, getCsrfToken } from '../../api/client'
import { passwordProblem } from '../../lib/validate'
import { useBranding, useSessionSetter } from '../../queries/session'
import { Button, Loading, TextField } from '../../ui/controls'
import { ErrorNote, Notice } from '../../ui/feedback'
import { NewPasswordFields } from './Password'
import { PublicCard } from './PublicCard'

async function fetchJoinInfo(token: string): Promise<JoinLinkInfo> {
  const res = await fetch(apiUrl(`/admin/api/join/${encodeURIComponent(token)}`), { credentials: 'include' })
  if (!res.ok) throw new Error('join_invalid')
  return (await res.json()) as JoinLinkInfo
}

async function submitJoin(token: string, body: { shop_name: string; name: string; email: string; password: string; language: string }): Promise<Session> {
  const csrf = getCsrfToken()
  const res = await fetch(apiUrl(`/admin/api/join/${encodeURIComponent(token)}`), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as Problem | null
    throw new ApiError(res.status, err, res.statusText || `HTTP ${res.status}`)
  }
  return (await res.json()) as Session
}

/** /join/{token}: reusable brand self-signup link. Fill in shop + account details and enter the portal directly. */
export function JoinScreen() {
  const { t, i18n } = useTranslation()
  const { token } = useParams({ from: '/public/join/$token' })
  const navigate = useNavigate()
  const setSession = useSessionSetter()
  const branding = useBranding()
  const [done, setDone] = useState(false)
  const info = useQuery({
    queryKey: ['join', token],
    queryFn: () => fetchJoinInfo(token),
    retry: false,
    enabled: !done,
  })
  const [shopName, setShopName] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [touched, setTouched] = useState(false)

  const accept = useMutation({
    mutationFn: () =>
      submitJoin(token, {
        shop_name: shopName.trim(),
        name: name.trim(),
        email: email.trim(),
        password,
        language: i18n.language,
      }),
    onSuccess: (s) => {
      setDone(true)
      setSession(s)
      void navigate({ to: '/' })
    },
  })

  if (info.isPending || branding.isPending) return <Loading />
  if (info.isError) {
    return (
      <PublicCard title={t('join.invalidTitle')}>
        <Notice tone="warn">{t('join.invalid')}</Notice>
        <div className="flex flex-wrap items-center justify-center gap-4 text-sm">
          {branding.data?.access_requests_enabled && (
            <Link to="/request-access" className="font-medium text-accent-strong underline underline-offset-2">
              {t('login.requestAccess')}
            </Link>
          )}
          <Link to="/login" className="text-stone-600 underline underline-offset-2 hover:text-stone-900">
            {t('password.backToLogin')}
          </Link>
        </div>
      </PublicCard>
    )
  }

  const brand = info.data?.portal_name || branding.data?.name || '—'
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  return (
    <PublicCard title={t('join.title', { brand })}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          setTouched(true)
          if (shopName.trim() && name.trim() && validEmail && !passwordProblem(password) && password === confirm) {
            accept.mutate()
          }
        }}
      >
        <TextField label={t('fields.shopName')} value={shopName} onChange={(e) => setShopName(e.target.value)} autoComplete="organization" error={touched && !shopName.trim() ? t('validate.required') : null} />
        <TextField label={t('fields.yourName')} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={touched && !name.trim() ? t('validate.required') : null} />
        <TextField label={t('fields.email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" error={touched && !validEmail ? t('validate.email') : null} />
        <NewPasswordFields password={password} setPassword={setPassword} confirm={confirm} setConfirm={setConfirm} touched={touched} />
        <ErrorNote error={accept.error} />
        {accept.error instanceof ApiError && accept.error.code === 'email_in_use' && (
          <div className="flex flex-wrap items-center justify-center gap-4 text-sm">
            <Link to="/login" className="font-medium text-accent-strong underline underline-offset-2">
              {t('login.submit')}
            </Link>
            <Link to="/forgot-password" className="text-stone-600 underline underline-offset-2 hover:text-stone-900">
              {t('login.forgot')}
            </Link>
          </div>
        )}
        <Button type="submit" variant="primary" className="w-full" loading={accept.isPending}>
          {t('join.submit')}
        </Button>
        <p className="text-center text-sm">
          <Link to="/login" className="text-stone-600 underline underline-offset-2 hover:text-stone-900">
            {t('password.backToLogin')}
          </Link>
        </p>
      </form>
    </PublicCard>
  )
}
