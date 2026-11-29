import { useEffect, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { api } from '../../lib/api'
import { buttonClass, inputClass, textActionClass } from '../ui/styles'

export function PasswordRecoveryForm({
  initialEmail,
  onReturn,
}: {
  initialEmail: string
  onReturn: (email: string, reset: boolean) => void
}) {
  const pending = useRef<AbortController>(null)
  const [email, setEmail] = useState(initialEmail)
  const [codeRequested, setCodeRequested] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => () => pending.current?.abort(), [])

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const controller = new AbortController()
    pending.current?.abort()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const endpoint = codeRequested ? 'reset-password' : 'forgot-password'
      const body = codeRequested
        ? { email, code: form.get('code'), password: form.get('password') }
        : { email }
      await api('/api/auth/' + endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (codeRequested) onReturn(email, true)
      else setCodeRequested(true)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : 'Couldn’t reset your password.',
        )
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-lg px-4 py-10 sm:px-8">
      <div className="rounded-xl border border-line bg-white p-6 shadow-sm sm:p-8">
        <h1 className="mb-5 text-2xl font-semibold tracking-tight">
          Reset password
        </h1>
        {codeRequested && (
          <p role="status" className="mb-4 text-sm text-muted">
            If an account exists for <strong>{email}</strong>, a reset code will
            be sent.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <form
          key={String(codeRequested)}
          className="space-y-4"
          onSubmit={(event) => void submit(event)}
        >
          {codeRequested ? (
            <>
              <label className="block text-sm font-medium">
                Reset code
                <input
                  name="code"
                  className={inputClass + ' mt-2'}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  pattern="[0-9]{8}"
                  required
                />
              </label>
              <label className="block text-sm font-medium">
                New password
                <input
                  name="password"
                  type="password"
                  className={inputClass + ' mt-2'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <span className="mt-1 block text-xs text-muted">
                  At least 8 characters, including a number and a symbol.
                </span>
              </label>
            </>
          ) : (
            <label className="block text-sm font-medium">
              Email address
              <input
                type="email"
                className={inputClass + ' mt-2'}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
          )}
          <button
            type="submit"
            className={buttonClass + ' w-full'}
            disabled={busy}
          >
            {busy
              ? 'Please wait…'
              : codeRequested
                ? 'Reset password'
                : 'Send reset code'}
          </button>
        </form>
        <div className="mt-3 flex flex-wrap justify-between gap-1">
          <button
            type="button"
            className={textActionClass}
            disabled={busy}
            onClick={() => onReturn(email, false)}
          >
            Back to log in
          </button>
          {codeRequested && (
            <button
              type="button"
              className={textActionClass}
              disabled={busy}
              onClick={() => {
                setError('')
                setCodeRequested(false)
              }}
            >
              Use a different email or resend
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
