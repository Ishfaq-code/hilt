import { useEffect, useRef, useState } from 'react'
import { useToast } from '../../hooks/useToast'
import { api } from '../../lib/api'
import { apiUrl } from '../../lib/platform'
import { Dialog } from '../ui/Dialog'
import { buttonClass, inputClass, secondaryClass } from '../ui/styles'

type Subscription = { path: string | null }

const subscriptionPath = '/api/calendar/subscription'

export function CalendarSubscription() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        className={secondaryClass + ' min-h-11'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Subscribe to calendar
      </button>
      {open && <SubscriptionDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function SubscriptionDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast()
  const field = useRef<HTMLInputElement>(null)
  const [subscription, setSubscription] = useState<Subscription>()
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const url = subscription?.path
    ? new URL(apiUrl(subscription.path), window.location.origin).href
    : ''

  useEffect(() => {
    const request = new AbortController()
    api<Subscription>(subscriptionPath, { signal: request.signal })
      .then(setSubscription)
      .catch(() => {
        if (!request.signal.aborted)
          setError('Couldn’t load your calendar link.')
      })
    return () => request.abort()
  }, [attempt])

  async function changeSubscription(method: 'POST' | 'DELETE') {
    setSaving(true)
    setError('')
    try {
      if (method === 'POST') {
        setSubscription(await api<Subscription>(subscriptionPath, { method }))
      } else {
        await api(subscriptionPath, { method })
        setSubscription({ path: null })
        toast({ title: 'Calendar link disabled' })
      }
    } catch {
      setError('Couldn’t update your calendar link. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      toast({ title: 'Calendar link copied' })
    } catch {
      field.current?.focus()
      field.current?.select()
    }
  }

  return (
    <Dialog title="Subscribe to calendar" compact onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Add the events you RSVP to in Hilt. Your calendar app checks for
          updates on its own schedule.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {!subscription ? (
          error ? (
            <button
              type="button"
              className={secondaryClass}
              onClick={() => {
                setError('')
                setAttempt((value) => value + 1)
              }}
            >
              Try again
            </button>
          ) : (
            <p role="status" className="text-sm text-muted">
              Loading…
            </p>
          )
        ) : url ? (
          <>
            <label className="block space-y-1.5 text-sm font-medium">
              Calendar link
              <input ref={field} className={inputClass} value={url} readOnly />
            </label>
            <p className="text-sm text-muted">
              Paste this into your calendar app’s subscription settings. Anyone
              with this link can see your synced events.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className={buttonClass}
                disabled={saving}
                onClick={() => void copyLink()}
              >
                Copy link
              </button>
              <button
                type="button"
                className="inline-flex min-h-10 items-center text-sm font-semibold text-red-700 hover:underline disabled:opacity-50"
                disabled={saving}
                onClick={() => void changeSubscription('DELETE')}
              >
                Disable link
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className={buttonClass}
            disabled={saving}
            onClick={() => void changeSubscription('POST')}
          >
            Create subscription link
          </button>
        )}
      </div>
    </Dialog>
  )
}
