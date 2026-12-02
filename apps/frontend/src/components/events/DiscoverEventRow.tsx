import { useEffect, useRef, useState } from 'react'
import { useEventDirectory } from '../../hooks/useEventDirectory'
import { HorizontalCardRow } from '../ui/HorizontalCardRow'
import { DiscoverEventCard } from './DiscoverEventCard'

export function DiscoverEventRow({
  title = 'Popular',
  category,
}: {
  title?: string
  category?: string
}) {
  const section = useRef<HTMLDivElement>(null)
  const [inRange, setInRange] = useState(false)
  const enabled = !category || inRange
  const query = new URLSearchParams({ sort: 'popular' })
  if (category) query.set('eventCategory', category)
  const directory = useEventDirectory(query.toString(), 5, enabled)

  useEffect(() => {
    if (enabled || !section.current) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        setInRange(true)
      },
      { rootMargin: '240px 0px' },
    )
    observer.observe(section.current)
    return () => observer.disconnect()
  }, [enabled])

  return (
    <div ref={section}>
      <HorizontalCardRow title={title}>
        {directory.entries.map((entry) => (
          <li key={entry.club._id + ':' + entry.event._id}>
            <DiscoverEventCard entry={entry} />
          </li>
        ))}
        {directory.loading && (
          <li className="py-5 text-sm text-muted">
            <p role="status">Loading events…</p>
          </li>
        )}
        {directory.error && (
          <li className="space-y-2 py-5 text-sm text-red-700">
            <p role="alert">{directory.error}</p>
            <button
              type="button"
              className="font-semibold underline"
              onClick={directory.retry}
            >
              Try again
            </button>
          </li>
        )}
        {!directory.loading &&
          !directory.error &&
          !directory.entries.length && (
            <li className="py-5 text-sm text-muted">
              <p role="status">No upcoming events.</p>
            </li>
          )}
      </HorizontalCardRow>
    </div>
  )
}
