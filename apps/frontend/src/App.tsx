import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { NativeLayout } from './components/layout/NativeLayout'
import { SiteLayout } from './components/layout/SiteLayout'
import { isNativeApp } from './lib/platform'
import HomePage from './pages/HomePage'

const AccountPage = lazy(() => import('./pages/AccountPage'))
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'))
const ApplicationPage = lazy(() => import('./pages/ApplicationPage'))
const AuthEntryPage = lazy(() => import('./pages/AuthEntryPage'))
const CheckInPage = lazy(() => import('./pages/CheckInPage'))
const ClubSearchPage = lazy(() => import('./pages/ClubSearchPage'))
const EventsPage = lazy(() => import('./pages/EventsPage'))
const MyOrganizationsPage = lazy(() => import('./pages/MyOrganizationsPage'))
const OrganizationsPage = lazy(() => import('./pages/OrganizationsPage'))
const OrganizationManagePage = lazy(
  () => import('./pages/OrganizationManagePage'),
)
const ClubPreviewRedirect = lazy(() => import('./pages/ClubPreviewRedirect'))

function App() {
  return (
    <Routes>
      <Route element={isNativeApp ? <NativeLayout /> : <SiteLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<ClubSearchPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/login" element={<AuthEntryPage mode="login" />} />
        <Route path="/register" element={<AuthEntryPage mode="register" />} />
        <Route path="/qr" element={<CheckInPage key="qr" mode="qr" />} />
        <Route path="/scan" element={<CheckInPage key="scan" mode="scan" />} />
        <Route path="/application" element={<ApplicationPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/my-organizations" element={<MyOrganizationsPage />} />
        <Route
          path="/organizations/:organizationId"
          element={<ClubPreviewRedirect />}
        />
        <Route
          path="/organizations/:organizationId/manage"
          element={<OrganizationManagePage />}
        />
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route
          path="/admin/organizations/:organizationId/manage"
          element={<OrganizationManagePage admin />}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
