import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

export function SiteLayout() {
  const session = useCurrentUser()
  const { user, token } = session
  const showApply = !token || user?.role === 'user'

  return (
    <div className="site-shell">
      <SiteHeader user={user} showApply={showApply} />
      <main className="site-content">
        <Suspense
          fallback={
            <p role="status" className="p-4">
              Loading…
            </p>
          }
        >
          <Outlet context={session} />
        </Suspense>
      </main>
      <SiteFooter showApply={showApply} />
    </div>
  )
}
