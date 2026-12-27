import { useState } from 'react'
import { AlertCircle, Lock, ShieldCheck } from 'lucide-react'
import { adminLogin } from '../api/admin'
import { clearAdminSession, setAdminSession } from '../api/client'

function extractErrorMessage(err) {
  const data = err?.response?.data
  if (typeof data === 'string' && data.trim()) {
    return data
  }
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string') return data.detail
    if (typeof data.error === 'string') return data.error
    if (Array.isArray(data.non_field_errors) && data.non_field_errors[0]) {
      return data.non_field_errors[0]
    }
    for (const val of Object.values(data)) {
      if (Array.isArray(val) && typeof val[0] === 'string') return val[0]
      if (typeof val === 'string') return val
    }
  }
  return err?.message || 'Unable to sign in. Please verify credentials and backend availability.'
}

export default function AdminLogin({ onLoginSuccess }) {
  const [empId, setEmpId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const trimmedEmpId = empId.trim()
    if (!trimmedEmpId || !password) {
      setError('Employee ID and password are required.')
      return
    }

    setSubmitting(true)
    setError('')

    try {
      const { data } = await adminLogin({ emp_id: trimmedEmpId, password })
      if (!data?.access || data?.employee?.role !== 'Admin') {
        clearAdminSession()
        setError('Admin role credentials are required for Command Center access.')
        return
      }
      setAdminSession(data)
      onLoginSuccess(data.employee)
    } catch (err) {
      setError(extractErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">TRIXUL Command Center</h1>
            <p className="text-xs text-slate-400">Depot Manager &amp; Admin Authentication</p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-emp-id" className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Admin Employee ID
            </label>
            <input
              id="admin-emp-id"
              name="emp_id"
              type="text"
              autoComplete="username"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              placeholder="e.g. admin-1001"
              disabled={submitting}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Password
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              disabled={submitting}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            <Lock className="w-4 h-4" />
            {submitting ? 'Signing in...' : 'Sign In to Command Center'}
          </button>
        </form>
      </div>
    </div>
  )
}
