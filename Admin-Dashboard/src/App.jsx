import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import AdminLogin from './components/AdminLogin'
import LiveDashboard from './pages/LiveDashboard'
import FleetHUD from './pages/FleetHUD'
import ShiftDispatcher from './pages/ShiftDispatcher'
import RevenueDashboard from './pages/RevenueDashboard'
import IncidentCenter from './pages/IncidentCenter'
import RouteManager from './pages/RouteManager'
import { useIncidents } from './hooks/useIncidents'
import {
  clearAdminSession,
  getStoredAccessToken,
  getStoredAdminUser,
  onAuthExpired,
} from './api/client'

function AppRoutes({ adminUser, onLogout }) {
  const { hasOpenSOS } = useIncidents()

  return (
    <Layout hasOpenSOS={hasOpenSOS} adminUser={adminUser} onLogout={onLogout}>
      <Routes>
        <Route path="/" element={<LiveDashboard />} />
        <Route path="/fleet" element={<FleetHUD />} />
        <Route path="/shifts" element={<ShiftDispatcher />} />
        <Route path="/revenue" element={<RevenueDashboard />} />
        <Route path="/incidents" element={<IncidentCenter />} />
        <Route path="/routes" element={<RouteManager />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

function readValidAdminUser() {
  const token = getStoredAccessToken()
  const user = getStoredAdminUser()
  if (token && user?.role === 'Admin') {
    return user
  }
  return null
}

export default function App() {
  const [adminUser, setAdminUser] = useState(readValidAdminUser)

  useEffect(() => {
    return onAuthExpired(() => {
      setAdminUser(null)
    })
  }, [])

  const handleLogout = () => {
    clearAdminSession()
    setAdminUser(null)
  }

  const isAuthenticated = Boolean(getStoredAccessToken() && adminUser?.role === 'Admin')

  if (!isAuthenticated) {
    return <AdminLogin onLoginSuccess={(employee) => setAdminUser(employee)} />
  }

  return (
    <BrowserRouter>
      <AppRoutes adminUser={adminUser} onLogout={handleLogout} />
    </BrowserRouter>
  )
}
