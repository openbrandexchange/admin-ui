import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { renderApp } from './render'
import { server } from './setup'

describe('Public invite & password reset UX', () => {
  it('shows password visibility toggles on reset password and offers recovery links on an expired token', async () => {
    server.use(
      http.post('/admin/api/password/reset', () =>
        HttpResponse.json(
          { type: 'https://openbrandexchange.org/errors/invite_invalid', title: 'Not Found', status: 404, detail: 'Expired', obx_error: 'invite_invalid' },
          { status: 404 },
        ),
      ),
    )

    const { user } = await renderApp('/reset-password/expired-token')

    const pwInput = await screen.findByLabelText('New password')
    const confirmInput = screen.getByLabelText('Repeat the password')
    expect(pwInput).toHaveAttribute('type', 'password')

    const toggles = screen.getAllByRole('button', { name: 'Show password' })
    expect(toggles).toHaveLength(2)
    await user.click(toggles[0])
    expect(pwInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(pwInput).toHaveAttribute('type', 'password')

    // Normal screen also offers a back-to-login escape link.
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login')

    await user.type(pwInput, 'correct-horse-battery')
    await user.type(confirmInput, 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Save password and log in' }))

    expect(await screen.findByRole('heading', { name: 'This link no longer works' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password')
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login')
  })

  it('offers login and forgot-password recovery on an expired invite', async () => {
    server.use(
      http.get('/admin/api/invites/:token', () =>
        HttpResponse.json(
          { type: 'https://openbrandexchange.org/errors/invite_invalid', title: 'Not Found', status: 404, detail: 'Expired', obx_error: 'invite_invalid' },
          { status: 404 },
        ),
      ),
    )

    await renderApp('/invite/used-token')

    expect(await screen.findByRole('heading', { name: 'This invitation no longer works' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/forgot-password')
  })

  it('validates forgot-password inline and lets the user try another email address after sending', async () => {
    const { user } = await renderApp('/forgot-password')

    const submit = await screen.findByRole('button', { name: 'Send link' })
    await user.click(submit)
    expect(await screen.findByText('Please fill this in.')).toBeInTheDocument()

    const emailInput = screen.getByLabelText('Email address')
    await user.type(emailInput, 'not-an-email')
    await user.click(submit)
    expect(await screen.findByText('This does not look like an email address.')).toBeInTheDocument()

    await user.clear(emailInput)
    await user.type(emailInput, 'buyer@shop.example')
    await user.click(submit)

    expect(await screen.findByText(/you will receive an email with a link/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try another email address' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send link' })).toBeInTheDocument())
  })
})
