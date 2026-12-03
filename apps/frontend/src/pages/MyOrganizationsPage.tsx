import { useEffect, useState } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'
import { EventCalendar } from '../components/events/EventCalendar'
import { JoinedClubList } from '../components/organizations/JoinedClubList'
import { JoinedOrganizationDetails } from '../components/organizations/JoinedOrganizationDetails'
import { ClubNavigation } from '../components/organizations/ClubNavigation'
import { Icon } from '../components/ui/Icon'
import { secondaryClass } from '../components/ui/styles'
import { useAuthToken } from '../hooks/useAuthToken'
import { useToast } from '../hooks/useToast'
import { api } from '../lib/api'
import { authEntry } from '../lib/authFlow'
import { isNativeApp } from '../lib/platform'
import type { Organization } from '../types'
import type { Membership as ClubMembership } from '../types/management'

type Membership = Omit<ClubMembership, 'organizationId'> & {
  organizationId: Organization | null
}

export default function MyOrganizationsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const token = useAuthToken()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const requested = params.get('club')
  const tab = params.get('tab') === 'events' ? 'Events' : 'Home'
  const [items, setItems] = useState<Membership[]>([])
  const [loading, setLoading] = useState(true)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    api<Membership[]>('/api/memberships/mine')
      .then((memberships) => {
        if (active) {
          setItems(memberships)
        }
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : 'Couldn’t load your clubs.',
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])
  if (!token) return <Navigate {...authEntry('login', {})} />
  const organizations = items.flatMap(
    ({ _id: membershipId, organizationId, roles, permissions }) =>
      organizationId
        ? [{ ...organizationId, membershipId, roles, permissions }]
        : [],
  )
  const selected = organizations.find(
    (organization) => organization._id === requested,
  )

  function selectTab(tab: 'Home' | 'Events') {
    const next = new URLSearchParams(params)
    if (tab === 'Events') next.set('tab', 'events')
    else next.delete('tab')
    setParams(
      next,
      isNativeApp ? { replace: true, state: location.state } : undefined,
    )
  }

  async function leaveClub(membershipId: string, club: Organization) {
    setLeaving(true)
    try {
      await api('/api/memberships/' + membershipId, { method: 'DELETE' })
      setItems((memberships) =>
        memberships.filter((membership) => membership._id !== membershipId),
      )
      if (
        window.location.pathname === location.pathname &&
        new URLSearchParams(window.location.search).get('club') === club._id
      ) {
        setParams({}, { replace: true })
      }
      toast({ title: 'Club left', description: club.name })
    } catch (cause) {
      toast({
        title:
          cause instanceof Error ? cause.message : 'Couldn’t leave the club.',
        variant: 'destructive',
      })
    } finally {
      setLeaving(false)
    }
  }

  function selectClub(id: string) {
    setParams(
      { club: id },
      isNativeApp ? { state: { fromClubList: true } } : undefined,
    )
  }

  function backToClubs() {
    if (location.state?.fromClubList) navigate(-1)
    else setParams({}, { replace: true })
  }

  const status = (
    <>
      {loading && (
        <p role="status" className="col-span-full text-sm text-muted">
          Loading your clubs…
        </p>
      )}
      {error && (
        <p role="alert" className="col-span-full text-sm text-muted">
          {error}
        </p>
      )}
    </>
  )
  const details = selected && (
    <JoinedOrganizationDetails
      key={selected._id}
      selected={selected}
      tab={tab}
      setTab={selectTab}
      leaving={leaving}
      onLeave={() => void leaveClub(selected.membershipId, selected)}
    />
  )

  if (isNativeApp) {
    const calendar = params.get('view') === 'calendar'
    const drillDown = Boolean(selected) || calendar
    return (
      <section className="mx-auto max-w-3xl space-y-4 px-4 pt-5">
        {drillDown ? (
          <button
            type="button"
            aria-label="Back to my clubs"
            onClick={backToClubs}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent"
          >
            <Icon name="back" size={18} />
            My clubs
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">My clubs</h1>
            <Link
              to="?view=calendar"
              state={{ fromClubList: true }}
              className={secondaryClass + ' min-h-11'}
            >
              <Icon name="calendar" />
              Calendar
            </Link>
          </div>
        )}
        {status}
        {!loading &&
          !error &&
          (details ??
            (calendar ? (
              <EventCalendar scope="mine" />
            ) : (
              <JoinedClubList
                organizations={organizations}
                onSelect={selectClub}
              />
            )))}
      </section>
    )
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[auto_minmax(0,1fr)] gap-4 px-4 pt-9 sm:px-8 sm:pt-13 md:grid-cols-[12rem_minmax(0,1fr)] lg:grid-cols-[13rem_minmax(0,1fr)]">
      <h1 className="self-center text-3xl font-semibold tracking-tight sm:text-5xl md:col-span-full md:mb-2">
        My clubs
      </h1>
      {status}
      {!loading && !error && (
        <>
          <ClubNavigation
            organizations={organizations}
            selected={selected}
            onSelect={(id) => setParams(id ? { club: id } : {})}
          />
          <section className="col-span-full min-w-0 md:col-span-1">
            {details ?? <EventCalendar scope="mine" />}
          </section>
        </>
      )}
    </div>
  )
}
