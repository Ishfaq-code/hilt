import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuthPage } from '../../hooks/useAuthPage'
import { useAuthToken } from '../../hooks/useAuthToken'
import { useToast } from '../../hooks/useToast'
import { api } from '../../lib/api'
import { shareCanceled, shareLink } from '../../lib/deviceShare'
import { eventApi, eventPath, rsvpChangedEvent } from '../../lib/events'
import { isNativeApp, publicUrl } from '../../lib/platform'
import type { Organization } from '../../types'
import type { ManagedEvent } from '../../types/management'
import { Icon } from '../ui/Icon'
import { buttonClass, panelClass, secondaryClass } from '../ui/styles'
import { EventBanner } from './EventBanner'
import { RsvpButton } from './RsvpButton'
import { OrganizationAvatar } from '../organizations/OrganizationAvatar'

type Entry = {
  club: Pick<Organization, '_id' | 'name' | 'tags' | 'assets'>
  event: ManagedEvent
  rsvpCount: number
}

type Participation = { rsvped: boolean }

export function DiscoverEventCard({ entry }: { entry: Entry }) {
  const { toast } = useToast()
  const openLogin = useAuthPage()
  const token = useAuthToken()
  const location = useLocation()
  const [participation, setParticipation] = useState<{
    token: string
    rsvped: boolean
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)

  const { club, event } = entry
  const imageSource =
    event.banner ||
    club.assets?.find((asset) => /logo|icon/i.test(asset.type))?.link
  const endpoint = eventApi(club._id, event._id)
  const url = publicUrl(eventPath(club._id, event._id)).href
  const start = new Date(event.startDatetime)
  const hasStarted = now >= start.getTime()

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!token) return

    const request = new AbortController()
    api<Participation>(endpoint + '/participation', { signal: request.signal })
      .then((result) => {
        if (!request.signal.aborted) {
          setParticipation({ token, rsvped: result.rsvped })
        }
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) {
          setError(
            cause instanceof Error ? cause.message : 'Couldn’t load your RSVP.',
          )
        }
      })
    return () => request.abort()
  }, [endpoint, token])

  async function share() {
    setError('')
    try {
      const result = await shareLink(url, event.name)
      if (result === 'copied') toast({ title: 'Link copied' })
    } catch (cause) {
      if (shareCanceled(cause)) return
      setError('Couldn’t share this event.')
    }
  }

  async function rsvp(interested: boolean) {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ rsvped: boolean }>(endpoint + '/rsvp', {
        method: 'PUT',
        body: JSON.stringify({ interested }),
      })
      setParticipation({ token: token ?? '', rsvped: result.rsvped })
      window.dispatchEvent(new Event(rsvpChangedEvent))
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Couldn’t update your RSVP.',
      )
    } finally {
      setBusy(false)
    }
  }

  const rsvped =
    participation?.token === token ? participation.rsvped : undefined
  const preview = new URLSearchParams(location.search)
  preview.set('club', club._id)
  preview.set('event', event._id)

  return (
    <article className={panelClass + ' flex h-full flex-col overflow-hidden'}>
      <div className="relative grid h-28 shrink-0 place-items-center overflow-hidden bg-paper">
        {imageSource ? (
          <EventBanner src={imageSource} className="h-full w-full" />
        ) : (
          <OrganizationAvatar
            organization={club}
            className="size-10 text-xs sm:size-12"
          />
        )}
        <button
          type="button"
          aria-label="Share event"
          title="Share event"
          className={
            secondaryClass + ' absolute top-2.5 right-2.5 size-10 p-0!'
          }
          onClick={() => void share()}
        >
          <Icon name="share" />
        </button>
      </div>

      <div className="min-w-0 flex-1 px-3 pt-3">
        <p className="text-xs font-semibold text-accent">{club.name}</p>
        <h3 className="mt-0.5 font-semibold leading-snug text-ink">
          <Link
            to={{ search: '?' + preview }}
            aria-haspopup="dialog"
            className="hover:text-accent hover:underline"
          >
            {event.name}
          </Link>
        </h3>
        {event.tags.length > 0 && (
          <p className="mt-1 text-[11px] font-medium text-accent">
            {event.tags.slice(0, 2).join(' · ')}
          </p>
        )}
        {isNativeApp && event.description && (
          <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-muted">
            {event.description}
          </p>
        )}
        <div className="mt-1 flex flex-col gap-y-1.5 text-xs text-muted">
          <time
            dateTime={event.startDatetime}
            className="flex items-start gap-1.5"
          >
            <Icon name="calendar" size={14} />
            {start.toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })}{' '}
            @{' '}
            {start.toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            })}
          </time>
          {event.place && (
            <span className="flex items-start gap-1.5">
              <Icon name="pin" size={14} />
              {event.place}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5 px-3 pt-3 pb-4">
        <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-muted">
          <Icon name="people" size={14} />
          {entry.rsvpCount} going
        </span>
        {hasStarted ? (
          <button type="button" className={secondaryClass} disabled>
            {rsvped && <Icon name="check" size={16} />}
            {rsvped ? 'Going' : 'RSVP closed'}
          </button>
        ) : token ? (
          <RsvpButton
            going={rsvped}
            disabled={busy}
            onClick={() => void rsvp(!rsvped)}
          />
        ) : (
          <button
            type="button"
            className={buttonClass + ' max-[359px]:px-3'}
            onClick={() =>
              openLogin({
                from: location.pathname + '?' + preview + location.hash,
              })
            }
          >
            Log in to RSVP
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 px-3 pb-4 text-sm text-red-700">
          {error}
        </p>
      )}
    </article>
  )
}
